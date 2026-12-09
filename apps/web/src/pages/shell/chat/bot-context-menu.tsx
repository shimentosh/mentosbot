import { useLingui } from "@lingui/react/macro";
import type { Bot, BotSection } from "@rakazo/contracts";
import type { SnoozePreset } from "@rakazo/core";
import { SNOOZE_PRESETS, snoozePresetTime } from "@rakazo/core";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from "@rakazo/ui-web";
import {
  Archive,
  Bell,
  BellDot,
  Check,
  Clock,
  Copy,
  Eraser,
  Folder,
  FolderPlus,
  Pencil,
  Pin,
  Trash2,
  X,
} from "lucide-react";
import { useQueryUserId } from "../../../lib/query/query";
import { rpc } from "../../../lib/query/rpc";

type ChatMenuTarget = Pick<Bot, "name" | "pinned" | "sectionId" | "unread"> &
  Partial<Pick<Bot, "id" | "share">>;

const PRESET_DAYS: ReadonlySet<SnoozePreset> = new Set(["tomorrow", "nextWeek"]);

/** A roster row's context menu content; `onClose` serves the lazy-load error fallback. */
export function BotContextMenu({
  bot,
  onTogglePinned,
  sections,
  onMoveToSection,
  onCreateSection,
  onRenameSection,
  onToggleUnread,
  snoozed,
  onSnooze,
  onEdit,
  onDuplicate,
  onClear,
  onArchive,
  onDelete,
}: {
  bot: ChatMenuTarget;
  onClose: () => void;
  onTogglePinned: () => void;
  sections: BotSection[];
  onMoveToSection: (sectionId: string | null) => void;
  onCreateSection: () => void;
  onRenameSection?: (sectionId: string) => void;
  onToggleUnread: () => void;
  /** Snoozed until a time still ahead. */
  snoozed: boolean;
  /** An ISO wake time, or null to unsnooze. */
  onSnooze: (until: string | null) => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onClear: () => void;
  onArchive: () => void;
  onDelete: () => void;
}) {
  const { t, i18n } = useLingui();
  const userId = useQueryUserId();

  // A teammate's bot: the person files it in their own sidebar; its profile and lifecycle stay the
  // owner's.
  if (bot.share && bot.id) {
    const botId = bot.id;
    return (
      <ContextMenuContent aria-label={t`Actions for ${bot.name}`} className="w-[264px]">
        <PlacementItems
          bot={bot}
          sections={sections}
          onTogglePinned={onTogglePinned}
          onMoveToSection={onMoveToSection}
          onCreateSection={onCreateSection}
          onRenameSection={onRenameSection}
        />
        <ContextMenuItem onClick={onToggleUnread}>
          {bot.unread ? <BellDot /> : <Bell />}
          {bot.unread ? t`Mark as Read` : t`Mark as Unread`}
        </ContextMenuItem>
        {bot.share.level === "manage" ? (
          <ContextMenuItem onClick={onEdit}>
            <Pencil />
            {t`Edit Profile`}
          </ContextMenuItem>
        ) : null}
        <ContextMenuSeparator />
        <ContextMenuItem
          onClick={() =>
            void rpc.team
              .unshareBot({ botId, userId: userId ?? "" })
              .then(() => window.location.assign("/app"))
          }
        >
          <X />
          {t`Remove from my list`}
        </ContextMenuItem>
      </ContextMenuContent>
    );
  }
  const presetLabels: Record<SnoozePreset, string> = {
    hour: t`1 hour`,
    threeHours: t`3 hours`,
    tomorrow: t`Tomorrow`,
    nextWeek: t`Next week`,
  };
  const now = new Date();

  return (
    <ContextMenuContent
      aria-label={t`Actions for ${bot.name}`}
      className="max-h-[min(420px,calc(100vh-16px))] w-[264px] overflow-y-auto"
    >
      <PlacementItems
        bot={bot}
        sections={sections}
        onTogglePinned={onTogglePinned}
        onMoveToSection={onMoveToSection}
        onCreateSection={onCreateSection}
        onRenameSection={onRenameSection}
      />
      <ContextMenuItem onClick={onToggleUnread}>
        {bot.unread ? <BellDot /> : <Bell />}
        {bot.unread ? t`Mark as Read` : t`Mark as Unread`}
      </ContextMenuItem>
      {snoozed ? (
        <ContextMenuItem onClick={() => onSnooze(null)}>
          <Clock />
          {t`Unsnooze`}
        </ContextMenuItem>
      ) : (
        <ContextMenuSub>
          <ContextMenuSubTrigger>
            <Clock />
            {t`Snooze`}
          </ContextMenuSubTrigger>
          <ContextMenuSubContent className="min-w-[200px]">
            {SNOOZE_PRESETS.map((preset) => {
              const wake = snoozePresetTime(preset, now);
              return (
                <ContextMenuItem
                  key={preset}
                  // From the click, so a menu left open still snoozes from now.
                  onClick={() => onSnooze(snoozePresetTime(preset, new Date()).toISOString())}
                >
                  {presetLabels[preset]}
                  {PRESET_DAYS.has(preset) ? (
                    <span className="ms-auto text-label text-muted-foreground">
                      {i18n.date(wake, { weekday: "short", hour: "numeric", minute: "2-digit" })}
                    </span>
                  ) : null}
                </ContextMenuItem>
              );
            })}
          </ContextMenuSubContent>
        </ContextMenuSub>
      )}
      <ContextMenuSeparator />
      <ContextMenuItem onClick={onEdit}>
        <Pencil />
        {t`Edit Profile`}
      </ContextMenuItem>
      <ContextMenuItem onClick={onDuplicate}>
        <Copy />
        {t`Duplicate`}
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem onClick={onClear}>
        <Eraser />
        {t`Clear conversation`}
      </ContextMenuItem>
      <ContextMenuItem onClick={onArchive}>
        <Archive />
        {t`Archive`}
      </ContextMenuItem>
      <ContextMenuItem variant="destructive" onClick={onDelete}>
        <Trash2 />
        {t`Delete`}
      </ContextMenuItem>
    </ContextMenuContent>
  );
}

/** Pin and Move to: where the chat sits in this person's sidebar. */
function PlacementItems({
  bot,
  sections,
  onTogglePinned,
  onMoveToSection,
  onCreateSection,
  onRenameSection,
}: {
  bot: ChatMenuTarget;
  sections: BotSection[];
  onTogglePinned: () => void;
  onMoveToSection: (sectionId: string | null) => void;
  onCreateSection: () => void;
  onRenameSection?: (sectionId: string) => void;
}) {
  const { t } = useLingui();
  return (
    <>
      <ContextMenuItem onClick={onTogglePinned}>
        <Pin />
        {bot.pinned ? t`Unpin` : t`Pin`}
      </ContextMenuItem>
      <ContextMenuSub>
        <ContextMenuSubTrigger>
          <Folder />
          {t`Move to`}
        </ContextMenuSubTrigger>
        <ContextMenuSubContent className="max-h-[min(420px,calc(100vh-16px))] min-w-[180px] overflow-y-auto">
          {sections.map((section) => (
            <ContextMenuItem key={section.id} onClick={() => onMoveToSection(section.id)}>
              <Folder />
              <span dir="auto">{section.name}</span>
              {bot.sectionId === section.id ? <Check className="ms-auto" /> : null}
            </ContextMenuItem>
          ))}
          <ContextMenuItem onClick={() => onMoveToSection(null)}>
            <Folder />
            {t`Unassigned`}
            {bot.sectionId === null ? <Check className="ms-auto" /> : null}
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem onClick={onCreateSection}>
            <FolderPlus />
            {t`New section`}
          </ContextMenuItem>
          {bot.sectionId && onRenameSection ? (
            <ContextMenuItem onClick={() => onRenameSection(bot.sectionId!)}>
              <Pencil />
              {t`Rename section`}
            </ContextMenuItem>
          ) : null}
        </ContextMenuSubContent>
      </ContextMenuSub>
    </>
  );
}
