import type { Actor, Bot } from "@rakazo/contracts";
import type { BotAccessLevel, createRepos, PrismaClient } from "@rakazo/db";
import {
  listSharedBots,
  memberThreadViews,
  recordAuditEvent,
  runAsSystem,
  runAsTenant,
  sharedBotOwner,
  teamBotForOwner,
} from "@rakazo/db";
import { getLogger } from "@rakazo/logging";

/** What a procedure needs: reading it, using it, or changing it. */
export type BotNeed = "view" | BotAccessLevel;

/**
 * The procedures a teammate may call on a bot shared with them, and the access each needs. Anything
 * missing here stays the owner's alone: archiving, deleting, exporting and sharing settings
 * outside the team routes. A shared request runs as the bot's owner, so it reaches what the bot
 * reaches; `view` is reading its chat, files and screen, `chat` is using the bot, `manage` is
 * changing it or its computer. A team's owner may view every teammate's bot.
 */
export const SHARED_BOT_PROCEDURES: Readonly<Record<string, BotNeed>> = {
  "threads.head": "view",
  "threads.get": "view",
  "threads.messages": "view",
  "threads.subscribe": "view",
  "threads.send": "chat",
  "threads.stop": "chat",
  "threads.react": "chat",
  "threads.answer": "chat",
  "threads.followUp": "chat",
  "threads.markRead": "chat",
  "threads.markUnread": "chat",
  "bots.get": "view",
  "routines.list": "view",
  "skills.list": "view",
  "memory.list": "view",
  "computer.status": "view",
  "computer.boot": "chat",
  "computer.screenUrl": "view",
  "computer.heartbeat": "view",
  "computer.files": "view",
  "computer.readFile": "view",
  "computer.downloadFile": "view",
  "artifacts.get": "view",
  "artifacts.list": "view",
  "artifacts.create": "chat",
  "bots.update": "manage",
  "computer.stop": "manage",
  "computer.reset": "manage",
  "computer.recover": "manage",
  "computer.update": "manage",
  "computer.dismissDiskWarning": "manage",
  "computer.takeover": "manage",
  "computer.release": "manage",
  "computer.input": "manage",
  "computer.uploadFile": "manage",
  "computer.terminalUrl": "manage",
  "computer.commands": "manage",
};

/**
 * For a request about someone else's bot shared with the caller: the bot owner's actor to run it
 * as. Undefined when the procedure isn't shareable, the bot is the caller's, or nothing is shared.
 */
export async function sharedBotActor(
  prisma: PrismaClient,
  actor: Actor,
  path: readonly string[],
  input: unknown,
): Promise<Actor | undefined> {
  const need = SHARED_BOT_PROCEDURES[path.join(".")];
  const botId =
    input && typeof input === "object" && "botId" in input && typeof input.botId === "string"
      ? input.botId
      : undefined;
  if (!need || !botId) return undefined;
  // Failing closed: without an answer the request stays the caller's own, and the caller's own
  // checks refuse a bot that isn't theirs.
  const owner = await runAsSystem("check a bot shared with a teammate", async () => {
    const shared = await sharedBotOwner(prisma, { userId: actor.userId, botId, need });
    if (shared || need !== "view") return shared;
    const bot = await prisma.bot.findUnique({ where: { id: botId }, select: { userId: true } });
    if (!bot || bot.userId === actor.userId) return null;
    // The team's owner reads every teammate's bot, and nothing more.
    const overseen = await teamBotForOwner(prisma, {
      userId: actor.userId,
      spaceId: actor.spaceId,
      botId,
    }).catch(() => null);
    if (!overseen) return null;
    const user = await prisma.user.findUnique({
      where: { id: overseen.ownerUserId },
      select: { email: true },
    });
    if (!user) return null;
    // Watching a teammate's screen is recorded, like opening their chat.
    if (path.join(".") === "computer.screenUrl")
      await recordAuditEvent({
        action: "team.bot.screen_viewed",
        actor: { type: "user", id: actor.userId },
        spaceId: actor.spaceId,
        target: { type: "bot", id: overseen.id, label: overseen.name },
        metadata: { botOwner: overseen.ownerUserId },
      });
    return {
      ownerUserId: overseen.ownerUserId,
      ownerEmail: user.email,
      spaceId: actor.spaceId,
      level: "view" as const,
    };
  }).catch((error: unknown) => {
    getLogger().warn("shared bot lookup failed", { error });
    return null;
  });
  if (!owner) return undefined;
  return {
    userId: owner.ownerUserId,
    // A shared bot runs in its own Space, which the teammate need not have open.
    spaceId: owner.spaceId,
    email: owner.ownerEmail,
    isDeploymentOwner: false,
    // Someone the bot is shared with talks to it in their own chat; the team's owner only reads.
    ...(owner.level === "view" ? {} : { teammateUserId: actor.userId }),
  };
}

/**
 * Bots teammates share with this person, as their owners see them, so the chat, picker and
 * settings work alike. They follow the person into whichever Space they have open, so being given
 * a bot never means opening the team's workspace. Its section, pin and place in the list are the
 * person's own, kept on their access row, so filing it never moves it in the owner's sidebar.
 */
export async function listBotsSharedWith(
  prisma: PrismaClient,
  repos: Pick<ReturnType<typeof createRepos>, "listBots">,
  actor: Actor,
): Promise<SharedBot[]> {
  const shared = await runAsSystem("list bots teammates share", () =>
    listSharedBots(prisma, { userId: actor.userId }),
  );
  // Each owner's bots are read in the Space they live in, as the owner.
  const byOwnerSpace = new Map<string, typeof shared>();
  for (const entry of shared) {
    const key = `${entry.owner.userId}:${entry.spaceId}`;
    byOwnerSpace.set(key, [...(byOwnerSpace.get(key) ?? []), entry]);
  }
  const bots: SharedBot[] = [];
  for (const entries of byOwnerSpace.values()) {
    const first = entries[0]!;
    const owner = {
      ...actor,
      userId: first.owner.userId,
      email: first.owner.email,
      spaceId: first.spaceId,
    };
    const byId = new Map(entries.map((entry) => [entry.id, entry]));
    const [owned, chats] = await runAsTenant(owner, async () => {
      const listed = await repos.listBots(owner);
      return [
        listed,
        await memberThreadViews(prisma, {
          spaceId: first.spaceId,
          userId: actor.userId,
          botIds: listed.filter((bot) => byId.has(bot.id)).map((bot) => bot.id),
        }),
      ] as const;
    });
    for (const bot of owned) {
      const entry = byId.get(bot.id);
      if (!entry) continue;
      // The teammate's own chat with the bot, never the owner's.
      const chat = chats.get(bot.id);
      bots.push({
        ...bot,
        ...(chat
          ? {
              threadId: chat.threadId,
              unread: chat.unread,
              snoozedUntil: chat.snoozedUntil,
              preview: chat.preview,
              status: chat.status,
              threadStatus: chat.status,
              updatedAt: chat.newestAt.toISOString(),
              runErrorId: null,
              incomingCall: null,
            }
          : {}),
        // Listed in the Space the person has open, so opening it stays there.
        spaceId: actor.spaceId,
        pinned: entry.pinned,
        sectionId: entry.sectionId,
        share: {
          level: entry.level,
          ownerUserId: entry.owner.userId,
          ownerName: entry.owner.name.trim() || entry.owner.email,
        },
        listPosition: entry.position,
      });
    }
  }
  return bots;
}

/** A shared bot, with where the person last put it in their list (null: after their own). */
type SharedBot = Bot & { listPosition: number | null };

/**
 * The person's own bots with those shared with them in the order they last saved: each shared bot
 * goes back to the place it had in the whole list, and one never moved follows their own.
 */
export async function listBotsWithShared(
  prisma: PrismaClient,
  repos: Pick<ReturnType<typeof createRepos>, "listBots">,
  actor: Actor,
): Promise<Bot[]> {
  const [own, shared] = await Promise.all([
    repos.listBots(actor),
    listBotsSharedWith(prisma, repos, actor),
  ]);
  const list: Bot[] = [...own];
  const placed = shared
    .filter((bot) => bot.listPosition !== null)
    .sort((a, b) => (a.listPosition ?? 0) - (b.listPosition ?? 0));
  for (const { listPosition, ...bot } of placed)
    list.splice(Math.min(listPosition ?? list.length, list.length), 0, bot);
  for (const { listPosition, ...bot } of shared) if (listPosition === null) list.push(bot);
  return list;
}
