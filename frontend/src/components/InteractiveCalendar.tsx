import { useEffect, useMemo, useState, type DragEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  Users,
  Video,
  X,
} from "lucide-react";
import { api } from "../services/api";
import { playSound } from "../utils/sounds";
import type { CalendarEvent } from "../types";
import { CorbelSegmented } from "./CorbelWorkspace";
import { FormattedMarkdown } from "./FormattedMarkdown";
import { MiloAvatar } from "./MiloMascot";

type CalendarViewMode = "month" | "week" | "agenda";

export interface InteractiveCalendarProps {
  events: CalendarEvent[];
  onSync: () => void;
  onSilentSync: () => Promise<void>;
  onNewMeeting: (prefill?: {
    title?: string;
    description?: string;
    attendees?: string[];
    start?: string;
    end?: string;
  }) => void;
  onEditEvent: (evt: CalendarEvent) => void;
  onQuickReschedule: (evt: CalendarEvent, newStartIso: string, newEndIso: string) => Promise<void>;
  onDeleteEvent: (id: string) => void;
  isSyncing: boolean;
  calendarError?: string;
  onConnectGoogle?: () => void;
  toast?: (msg: string) => void;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const WEEK_HOURS = Array.from({ length: 15 }, (_, i) => i + 7); // 7 AM - 9 PM

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseEventDate(value?: string): { date: Date; allDay: boolean } {
  if (!value) return { date: new Date(), allDay: true };
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, day] = trimmed.split("-").map(Number);
    return { date: new Date(y, m - 1, day, 9, 0, 0), allDay: true };
  }
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return { date: new Date(), allDay: false };
  return { date: d, allDay: false };
}

function formatShortTime(d: Date, allDay: boolean): string {
  if (allDay) return "All day";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function addDays(base: Date, days: number): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  return d;
}

function startOfWeekMonday(d: Date): Date {
  const res = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = (res.getDay() + 6) % 7; // Mon=0 .. Sun=6
  res.setDate(res.getDate() - day);
  return res;
}

function makePrefillWindow(day: Date, startHour = 10, durationHours = 1): { start: string; end: string } {
  const s = new Date(day.getFullYear(), day.getMonth(), day.getDate(), startHour, 0, 0, 0);
  const e = new Date(s.getTime() + durationHours * 3600 * 1000);
  return { start: s.toISOString(), end: e.toISOString() };
}

export function InteractiveCalendar({
  events,
  onSync,
  onSilentSync,
  onNewMeeting,
  onEditEvent,
  onQuickReschedule,
  onDeleteEvent,
  isSyncing,
  calendarError,
  onConnectGoogle,
  toast,
}: InteractiveCalendarProps) {
  const today = useMemo(() => new Date(), []);
  const todayKey = toDateKey(today);

  const [viewMode, setViewMode] = useState<CalendarViewMode>("month");
  const [cursorDate, setCursorDate] = useState<Date>(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [selectedDayKey, setSelectedDayKey] = useState<string>(todayKey);
  const [dragEventId, setDragEventId] = useState<string | null>(null);
  const [dropTargetKey, setDropTargetKey] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date>(new Date());

  // Inline AI Calendar Assistant state
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiReply, setAiReply] = useState<string | null>(null);

  // Two-way live sync: refresh when Calendar tab opens, on window focus, and every 30s
  useEffect(() => {
    let mounted = true;
    const syncNow = async () => {
      try {
        await onSilentSync();
        if (mounted) setLastSyncedAt(new Date());
      } catch {
        /* ignore background transient errors */
      }
    };
    syncNow();
    const interval = window.setInterval(syncNow, 30000);
    const onFocus = () => {
      if (document.visibilityState === "visible") syncNow();
    };
    window.addEventListener("focus", syncNow);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      mounted = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", syncNow);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [onSilentSync]);

  // Index events by YYYY-MM-DD local date key
  const eventsByDay = useMemo(() => {
    const map = new Map<string, Array<CalendarEvent & { _start: Date; _end: Date; _allDay: boolean }>>();
    events.forEach((ev) => {
      const s = parseEventDate(ev.start);
      const e = parseEventDate(ev.end || ev.start);
      const key = toDateKey(s.date);
      const arr = map.get(key) || [];
      arr.push({ ...ev, _start: s.date, _end: e.date, _allDay: s.allDay });
      map.set(key, arr);
    });
    map.forEach((arr) => arr.sort((a, b) => a._start.getTime() - b._start.getTime()));
    return map;
  }, [events]);

  // Month grid cells (6 rows x 7 cols = 42 cells starting Monday)
  const monthGrid = useMemo(() => {
    const first = new Date(cursorDate.getFullYear(), cursorDate.getMonth(), 1);
    const start = startOfWeekMonday(first);
    return Array.from({ length: 42 }, (_, idx) => addDays(start, idx));
  }, [cursorDate]);

  // Week grid days (Mon..Sun containing cursorDate or selectedDayKey)
  const weekDays = useMemo(() => {
    const [y, m, d] = selectedDayKey.split("-").map(Number);
    const anchor = y && m && d ? new Date(y, m - 1, d) : cursorDate;
    const start = startOfWeekMonday(anchor);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [selectedDayKey, cursorDate]);

  const selectedDateObj = useMemo(() => {
    const [y, m, d] = selectedDayKey.split("-").map(Number);
    return y && m && d ? new Date(y, m - 1, d) : new Date();
  }, [selectedDayKey]);

  const selectedDayEvents = eventsByDay.get(selectedDayKey) || [];

  const groupedAgenda = useMemo(() => {
    const keys = Array.from(eventsByDay.keys()).sort();
    return keys.map((k) => {
      const [y, m, d] = k.split("-").map(Number);
      const dateObj = new Date(y, m - 1, d);
      return { key: k, dateObj, items: eventsByDay.get(k) || [] };
    });
  }, [eventsByDay]);

  const shiftPeriod = (dir: -1 | 1) => {
    if (viewMode === "week") {
      const next = addDays(selectedDateObj, dir * 7);
      setSelectedDayKey(toDateKey(next));
      setCursorDate(new Date(next.getFullYear(), next.getMonth(), 1));
    } else {
      const next = new Date(cursorDate.getFullYear(), cursorDate.getMonth() + dir, 1);
      setCursorDate(next);
    }
  };

  const jumpToToday = () => {
    const now = new Date();
    setCursorDate(new Date(now.getFullYear(), now.getMonth(), 1));
    setSelectedDayKey(toDateKey(now));
  };

  const handleDropOnDay = async (targetDay: Date, e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setDropTargetKey(null);
    const evId = dragEventId || e.dataTransfer.getData("text/plain");
    setDragEventId(null);
    if (!evId) return;
    const ev = events.find((item) => item.id === evId);
    if (!ev) return;

    const sParsed = parseEventDate(ev.start);
    const eParsed = parseEventDate(ev.end || ev.start);
    const durationMs = Math.max(30 * 60 * 1000, eParsed.date.getTime() - sParsed.date.getTime());

    if (sParsed.allDay) {
      const nextKey = toDateKey(targetDay);
      const nextEndKey = toDateKey(addDays(targetDay, 1));
      await onQuickReschedule(ev, nextKey, nextEndKey);
      setSelectedDayKey(nextKey);
      return;
    }

    const nextStart = new Date(
      targetDay.getFullYear(),
      targetDay.getMonth(),
      targetDay.getDate(),
      sParsed.date.getHours(),
      sParsed.date.getMinutes(),
      0,
      0
    );
    const nextEnd = new Date(nextStart.getTime() + durationMs);
    await onQuickReschedule(ev, nextStart.toISOString(), nextEnd.toISOString());
    setSelectedDayKey(toDateKey(targetDay));
  };

  const handleShiftOneDay = async (ev: CalendarEvent & { _start: Date; _end: Date; _allDay: boolean }, deltaDays: number) => {
    if (ev._allDay) {
      const nextStart = addDays(ev._start, deltaDays);
      const nextEnd = addDays(nextStart, 1);
      await onQuickReschedule(ev, toDateKey(nextStart), toDateKey(nextEnd));
      setSelectedDayKey(toDateKey(nextStart));
      return;
    }
    const nextStart = addDays(ev._start, deltaDays);
    const durationMs = Math.max(30 * 60 * 1000, ev._end.getTime() - ev._start.getTime());
    const nextEnd = new Date(nextStart.getTime() + durationMs);
    await onQuickReschedule(ev, nextStart.toISOString(), nextEnd.toISOString());
    setSelectedDayKey(toDateKey(nextStart));
  };

  const runAiCalendarCommand = async (rawPrompt?: string) => {
    const promptText = (rawPrompt ?? aiPrompt).trim();
    if (!promptText || aiBusy) return;
    playSound("send");
    setAiBusy(true);
    setAiReply(null);
    if (!rawPrompt) setAiPrompt("");
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
      const contextualMessage = `[Calendar Context: Today is ${new Date().toLocaleDateString("en-US", {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
      })}. Selected date in calendar UI: ${selectedDayKey}. Local timezone: ${tz}.] ${promptText}`;
      const res = await api.agentChat(contextualMessage, "calendar");
      setAiReply(res.content || "Done.");
      await onSilentSync();
      setLastSyncedAt(new Date());
      playSound("calendarBook");
      toast?.("Calendar updated via AI Assistant");
    } catch (err: any) {
      playSound("error");
      setAiReply(err.message || "Could not complete AI calendar command.");
    } finally {
      setAiBusy(false);
    }
  };

  const headerTitle =
    viewMode === "week"
      ? `${weekDays[0]?.toLocaleDateString("en-US", { month: "short", day: "numeric" })} – ${weekDays[6]?.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`
      : cursorDate.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  const urlMatch = calendarError?.match(/https:\/\/[^\s]+/);
  const activationUrl = urlMatch ? urlMatch[0] : null;

  return (
    <div className="flex flex-col gap-4">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <CorbelSegmented<CalendarViewMode>
            tabs
            label="Calendar view"
            items={[
              { id: "month", label: "Month" },
              { id: "week", label: "Week" },
              { id: "agenda", label: "Agenda" },
            ]}
            value={viewMode}
            onChange={(next) => {
              playSound("tab");
              setViewMode(next);
            }}
          />

          {viewMode !== "agenda" && (
            <div className="cb-pane inline-flex items-center gap-1 rounded-full p-1">
              <button
                type="button"
                onClick={() => shiftPeriod(-1)}
                aria-label="Previous period"
                className="grid h-8 w-8 place-items-center rounded-full hover:bg-[var(--cb-well)]"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                onClick={jumpToToday}
                className="rounded-full px-3 py-1 text-[12.5px] font-semibold hover:bg-[var(--cb-well)]"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => shiftPeriod(1)}
                aria-label="Next period"
                className="grid h-8 w-8 place-items-center rounded-full hover:bg-[var(--cb-well)]"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}

          <h2 className="ml-1 text-[18px] font-semibold tracking-[-0.02em]">{headerTitle}</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className="cb-faint hidden items-center gap-1.5 rounded-full bg-[var(--cb-well)] px-3 py-1.5 text-[11.5px] font-medium xl:inline-flex"
            title="Automatically syncs with Google Calendar on focus and every 30 seconds"
          >
            <span className="h-2 w-2 rounded-full bg-[var(--cb-up)]" />
            Two-way Google Sync · {lastSyncedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </span>
          <button
            type="button"
            onClick={async () => {
              await onSync();
              setLastSyncedAt(new Date());
            }}
            disabled={isSyncing}
            className="cb-btn cb-btn-sm"
          >
            <RefreshCw size={14} className={isSyncing ? "animate-spin" : ""} aria-hidden="true" />
            {isSyncing ? "Syncing…" : "Sync Google"}
          </button>
          <button
            type="button"
            onClick={() => onNewMeeting(makePrefillWindow(selectedDateObj, 10, 1))}
            className="cb-btn cb-btn-ink cb-btn-sm"
          >
            <Plus size={14} aria-hidden="true" />
            Schedule Event
          </button>
        </div>
      </div>

      {/* Inline AI Calendar Assistant */}
      <div className="cb-pane p-3 sm:px-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runAiCalendarCommand();
          }}
          className="flex flex-wrap items-center gap-2.5"
        >
          <MiloAvatar size={34} mood={aiBusy ? "syncing" : "calm"} />
          <input
            type="text"
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            placeholder="Ask Milo to manage your calendar: 'Schedule call tomorrow at 3 PM', 'Move Testing to Dec 8'..."
            className="min-w-[220px] flex-1 bg-transparent text-[13.5px] font-medium text-[var(--cb-text)] placeholder:text-[var(--cb-faint)] focus:outline-none"
          />
          <div className="flex flex-wrap items-center gap-1.5 max-lg:hidden">
            {[
              "Find free slots this week",
              "Block 1 hr focus tomorrow 10 AM",
              "Summarize this week",
            ].map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={aiBusy}
                onClick={() => runAiCalendarCommand(chip)}
                className="cb-muted rounded-full bg-[var(--cb-well)] px-2.5 py-1 text-[11.5px] font-semibold transition-colors hover:bg-[var(--cb-glass-3)]"
              >
                {chip}
              </button>
            ))}
          </div>
          <button type="submit" disabled={aiBusy || !aiPrompt.trim()} className="cb-btn cb-btn-ink cb-btn-sm">
            <Send size={13} aria-hidden="true" />
            {aiBusy ? "Milo working…" : "Ask Milo"}
          </button>
        </form>

        <AnimatePresence>
          {aiReply && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="mt-2.5 flex items-start justify-between gap-3 rounded-xl border border-[var(--cb-line)] bg-[var(--cb-surface-2)] px-4 py-3 text-[13px] leading-relaxed"
            >
              <div className="min-w-0 flex-1 overflow-x-auto">
                <FormattedMarkdown text={aiReply} />
              </div>
              <button
                type="button"
                onClick={() => setAiReply(null)}
                aria-label="Dismiss AI response"
                className="cb-muted mt-0.5 flex-none rounded-full p-1 hover:bg-[var(--cb-well)]"
              >
                <X size={14} />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Sync Notice Banner if Google Calendar API needs enabling */}
      {calendarError && (
        <div
          className="cb-pane flex flex-wrap items-center justify-between gap-3 p-4"
          style={{ borderColor: "var(--cb-down)", background: "var(--cb-down-soft)" }}
        >
          <div className="min-w-[240px] flex-1">
            <div className="text-[13.5px] font-bold" style={{ color: "var(--cb-down)" }}>
              Google Calendar Sync Notice
            </div>
            <div className="cb-muted mt-0.5 text-[12.5px]">{calendarError}</div>
          </div>
          <div className="flex flex-wrap gap-2">
            {activationUrl && (
              <button
                type="button"
                onClick={() => window.open(activationUrl, "_blank", "noreferrer")}
                className="cb-btn cb-btn-ink cb-btn-sm"
              >
                Enable Calendar API <ExternalLink size={12} />
              </button>
            )}
            {onConnectGoogle && (
              <button type="button" onClick={onConnectGoogle} className="cb-btn cb-btn-sm">
                Reconnect Google
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Split: Calendar Surface (Left 8 cols) + Selected Day Panel (Right 4 cols) */}
      <div className="grid grid-cols-12 gap-4 items-start">
        <div className="col-span-12 xl:col-span-8">
          {/* MONTH VIEW */}
          {viewMode === "month" && (
            <div className="cb-pane overflow-hidden">
              <div className="grid grid-cols-7 border-b border-[var(--cb-line)] bg-[var(--cb-surface-2)]">
                {WEEKDAYS.map((wd) => (
                  <div key={wd} className="cb-faint py-2.5 text-center text-[11.5px] font-semibold uppercase tracking-wider">
                    {wd}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7">
                {monthGrid.map((day) => {
                  const key = toDateKey(day);
                  const inMonth = day.getMonth() === cursorDate.getMonth();
                  const isToday = key === todayKey;
                  const isSelected = key === selectedDayKey;
                  const dayEvents = eventsByDay.get(key) || [];
                  const isDropping = dropTargetKey === key;

                  return (
                    <div
                      key={key}
                      onClick={() => setSelectedDayKey(key)}
                      onDoubleClick={() => onNewMeeting(makePrefillWindow(day, 10, 1))}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (dropTargetKey !== key) setDropTargetKey(key);
                      }}
                      onDragLeave={() => {
                        if (dropTargetKey === key) setDropTargetKey(null);
                      }}
                      onDrop={(e) => handleDropOnDay(day, e)}
                      className={`group relative flex min-h-[112px] cursor-pointer flex-col gap-1 border-b border-r border-[var(--cb-line)] p-2 transition-colors max-sm:min-h-[78px] max-sm:p-1 ${
                        isSelected
                          ? "bg-[var(--cb-primary-soft)]/50"
                          : !inMonth
                            ? "bg-[var(--cb-well)]/45 opacity-55"
                            : "hover:bg-[var(--cb-surface-2)]"
                      } ${isDropping ? "ring-2 ring-inset ring-[var(--cb-primary)]" : ""}`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`grid h-6 w-6 place-items-center rounded-full text-[12px] font-semibold ${
                            isToday
                              ? "bg-[var(--cb-pill)] text-[var(--cb-on-pill)]"
                              : isSelected
                                ? "bg-[var(--cb-glass-3)] text-[var(--cb-text)] ring-1 ring-[var(--cb-line-2)]"
                                : "cb-muted"
                          }`}
                        >
                          {day.getDate()}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedDayKey(key);
                            onNewMeeting(makePrefillWindow(day, 10, 1));
                          }}
                          title={`Schedule on ${day.toLocaleDateString()}`}
                          aria-label={`Add event on ${day.toLocaleDateString()}`}
                          className="grid h-5 w-5 place-items-center rounded-full opacity-0 transition-opacity hover:bg-[var(--cb-well)] group-hover:opacity-100 max-sm:hidden"
                        >
                          <Plus size={12} />
                        </button>
                      </div>

                      <div className="flex flex-col gap-1 overflow-hidden">
                        {dayEvents.slice(0, 3).map((ev) => (
                          <button
                            key={ev.id}
                            type="button"
                            draggable
                            onDragStart={(e) => {
                              setDragEventId(ev.id);
                              e.dataTransfer.setData("text/plain", ev.id);
                            }}
                            onDragEnd={() => {
                              setDragEventId(null);
                              setDropTargetKey(null);
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedDayKey(key);
                              onEditEvent(ev);
                            }}
                            title={`${formatShortTime(ev._start, ev._allDay)} · ${ev.title} (drag to reschedule)`}
                            className="flex w-full items-center gap-1.5 truncate rounded-lg bg-[var(--cb-glass-3)] px-1.5 py-0.5 text-left text-[11px] font-semibold shadow-[inset_0_0_0_1px_var(--cb-line)] transition-transform hover:scale-[1.01] max-sm:px-1"
                          >
                            <span
                              className="h-1.5 w-1.5 flex-none rounded-full"
                              style={{ background: ev.source === "google" ? "var(--cb-up)" : "var(--cb-primary)" }}
                            />
                            <span className="cb-faint flex-none max-md:hidden">
                              {ev._allDay ? "All day" : ev._start.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                            </span>
                            <span className="truncate">{ev.title}</span>
                          </button>
                        ))}
                        {dayEvents.length > 3 && (
                          <span className="cb-faint px-1 text-[10.5px] font-semibold">+{dayEvents.length - 3} more</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="cb-faint flex items-center justify-between px-4 py-2 text-[11.5px]">
                <span>Tip: Click a day to inspect, double-click to schedule, or drag an event pill onto another day to reschedule.</span>
                <span className="inline-flex items-center gap-3 max-sm:hidden">
                  <span className="inline-flex items-center gap-1">
                    <i className="h-2 w-2 rounded-full bg-[var(--cb-up)]" /> Google Synced
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <i className="h-2 w-2 rounded-full bg-[var(--cb-primary)]" /> Local
                  </span>
                </span>
              </div>
            </div>
          )}

          {/* WEEK TIMELINE VIEW */}
          {viewMode === "week" && (
            <div className="cb-pane overflow-hidden">
              <div className="grid grid-cols-[58px_repeat(7,minmax(0,1fr))] border-b border-[var(--cb-line)] bg-[var(--cb-surface-2)]">
                <div className="py-2.5" />
                {weekDays.map((wd) => {
                  const key = toDateKey(wd);
                  const isToday = key === todayKey;
                  const isSel = key === selectedDayKey;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelectedDayKey(key)}
                      className={`flex flex-col items-center py-2 transition-colors ${isSel ? "bg-[var(--cb-primary-soft)]/50" : "hover:bg-[var(--cb-well)]"}`}
                    >
                      <span className="cb-faint text-[11px] font-semibold uppercase">
                        {wd.toLocaleDateString("en-US", { weekday: "short" })}
                      </span>
                      <span
                        className={`mt-0.5 grid h-6 w-6 place-items-center rounded-full text-[12.5px] font-bold ${
                          isToday ? "bg-[var(--cb-pill)] text-[var(--cb-on-pill)]" : ""
                        }`}
                      >
                        {wd.getDate()}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="cb-scroll max-h-[540px] overflow-y-auto">
                {WEEK_HOURS.map((hr) => (
                  <div key={hr} className="grid grid-cols-[58px_repeat(7,minmax(0,1fr))] border-b border-[var(--cb-line)] last:border-b-0">
                    <div className="cb-faint border-r border-[var(--cb-line)] pr-2 pt-1.5 text-right text-[11px]">
                      {hr === 12 ? "12 PM" : hr > 12 ? `${hr - 12} PM` : `${hr} AM`}
                    </div>
                    {weekDays.map((wd) => {
                      const key = toDateKey(wd);
                      const slotEvents = (eventsByDay.get(key) || []).filter((ev) => !ev._allDay && ev._start.getHours() === hr);
                      return (
                        <div
                          key={`${key}-${hr}`}
                          onClick={() => onNewMeeting(makePrefillWindow(wd, hr, 1))}
                          className="min-h-[46px] cursor-pointer border-r border-[var(--cb-line)] p-1 transition-colors last:border-r-0 hover:bg-[var(--cb-surface-2)]"
                        >
                          {slotEvents.map((ev) => (
                            <button
                              key={ev.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedDayKey(key);
                                onEditEvent(ev);
                              }}
                              className="mb-1 flex w-full flex-col rounded-lg bg-[var(--cb-pill)] px-2 py-1 text-left text-[11px] font-semibold text-[var(--cb-on-pill)] shadow-sm"
                            >
                              <span className="truncate">{ev.title}</span>
                              <span className="text-[10px] opacity-75">
                                {formatShortTime(ev._start, false)}
                              </span>
                            </button>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* AGENDA LIST VIEW */}
          {viewMode === "agenda" && (
            <div className="cb-pane p-4 sm:p-5">
              {groupedAgenda.length > 0 ? (
                <div className="flex flex-col gap-5">
                  {groupedAgenda.map((group) => (
                    <div key={group.key}>
                      <div className="mb-2 flex items-center justify-between border-b border-[var(--cb-line)] pb-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedDayKey(group.key)}
                          className="text-[13.5px] font-bold hover:underline"
                        >
                          {group.dateObj.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", year: "numeric" })}
                          {group.key === todayKey && (
                            <span className="ml-2 rounded-full bg-[var(--cb-pill)] px-2 py-0.5 text-[10.5px] text-[var(--cb-on-pill)]">
                              Today
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onNewMeeting(makePrefillWindow(group.dateObj, 10, 1))}
                          className="cb-muted text-[12px] font-semibold hover:underline"
                        >
                          + Add
                        </button>
                      </div>
                      <div className="grid gap-2">
                        {group.items.map((ev) => (
                          <div
                            key={ev.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--cb-surface-2)] px-4 py-3 shadow-[inset_0_0_0_1px_var(--cb-line)]"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-[14.5px] font-semibold">{ev.title}</span>
                                {ev.source === "google" && (
                                  <span
                                    className="rounded-full px-2 py-0.5 text-[10.5px] font-semibold"
                                    style={{ background: "var(--cb-up-soft)", color: "var(--cb-up)" }}
                                  >
                                    Google Synced
                                  </span>
                                )}
                              </div>
                              <div className="cb-muted mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
                                <span className="inline-flex items-center gap-1">
                                  <Clock size={12} />
                                  {ev._allDay ? "All day" : `${formatShortTime(ev._start, false)} – ${formatShortTime(ev._end, false)}`}
                                </span>
                                {ev.location && (
                                  <span className="inline-flex items-center gap-1">
                                    <MapPin size={12} />
                                    {ev.location}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {ev.hangoutLink && (
                                <a
                                  href={ev.hangoutLink}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="cb-btn cb-btn-sm"
                                >
                                  <Video size={13} /> Join
                                </a>
                              )}
                              {ev.htmlLink && (
                                <a href={ev.htmlLink} target="_blank" rel="noreferrer" className="cb-btn cb-btn-sm">
                                  Google <ExternalLink size={12} />
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => onEditEvent(ev)}
                                aria-label="Edit event"
                                className="grid h-8 w-8 place-items-center rounded-full hover:bg-[var(--cb-well)]"
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteEvent(ev.id)}
                                aria-label="Delete event"
                                className="grid h-8 w-8 place-items-center rounded-full text-[var(--cb-down)] hover:bg-[var(--cb-down-soft)]"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-12 text-center">
                  <CalendarIcon size={28} className="cb-faint mx-auto mb-2" />
                  <p className="font-semibold">No scheduled events</p>
                  <p className="cb-muted mt-1 text-[13px]">Click Schedule Event or ask AI to create your first meeting.</p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Selected Day Details & Quick Actions (Right 4 cols) */}
        <aside className="cb-pane col-span-12 flex flex-col gap-3.5 p-5 xl:col-span-4">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--cb-line)] pb-3">
            <div>
              <div className="cb-faint text-[11px] font-semibold uppercase tracking-wider">Selected Day</div>
              <h3 className="text-[16px] font-bold">
                {selectedDateObj.toLocaleDateString("en-US", { weekday: "short", month: "long", day: "numeric" })}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNewMeeting(makePrefillWindow(selectedDateObj, 10, 1))}
              className="cb-btn cb-btn-ink cb-btn-sm"
            >
              <Plus size={13} /> Add
            </button>
          </div>

          {selectedDayEvents.length > 0 ? (
            <div className="flex flex-col gap-2.5">
              {selectedDayEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-2xl bg-[var(--cb-surface-2)] p-3.5 shadow-[inset_0_0_0_1px_var(--cb-line)]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <strong className="text-[14px] font-semibold">{ev.title}</strong>
                        {ev.source === "google" && (
                          <span
                            className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                            style={{ background: "var(--cb-up-soft)", color: "var(--cb-up)" }}
                          >
                            Google
                          </span>
                        )}
                      </div>
                      <div className="cb-muted mt-1 flex items-center gap-1.5 text-[12px]">
                        <Clock size={12} />
                        {ev._allDay
                          ? "All day"
                          : `${formatShortTime(ev._start, false)} – ${formatShortTime(ev._end, false)}`}
                      </div>
                    </div>
                  </div>

                  {ev.location && (
                    <div className="cb-muted mt-1.5 flex items-center gap-1.5 text-[12px]">
                      <MapPin size={12} />
                      <span className="truncate">{ev.location}</span>
                    </div>
                  )}
                  {ev.attendees && ev.attendees.length > 0 && (
                    <div className="cb-muted mt-1.5 flex items-center gap-1.5 text-[12px]">
                      <Users size={12} />
                      <span className="truncate">{ev.attendees.join(", ")}</span>
                    </div>
                  )}
                  {ev.description && (
                    <p className="cb-muted mt-2 text-[12.5px] leading-relaxed">{ev.description}</p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[var(--cb-line)] pt-2.5">
                    <button type="button" onClick={() => onEditEvent(ev)} className="cb-btn cb-btn-sm">
                      <Pencil size={12} /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleShiftOneDay(ev, 1)}
                      title="Move event 1 day forward (syncs to Google Calendar)"
                      className="cb-btn cb-btn-sm"
                    >
                      +1 Day
                    </button>
                    {ev.hangoutLink && (
                      <a href={ev.hangoutLink} target="_blank" rel="noreferrer" className="cb-btn cb-btn-sm">
                        <Video size={12} /> Meet
                      </a>
                    )}
                    {ev.htmlLink && (
                      <a href={ev.htmlLink} target="_blank" rel="noreferrer" className="cb-btn cb-btn-sm" title="Open in Google Calendar">
                        <ExternalLink size={12} />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteEvent(ev.id)}
                      aria-label="Delete event"
                      className="ml-auto grid h-8 w-8 place-items-center rounded-full text-[var(--cb-down)] hover:bg-[var(--cb-down-soft)]"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-[var(--cb-line-2)] p-6 text-center">
              <p className="text-[13.5px] font-semibold">Clear schedule</p>
              <p className="cb-muted mt-1 text-[12.5px]">
                No events on {selectedDateObj.toLocaleDateString("en-US", { month: "short", day: "numeric" })}.
              </p>
              <button
                type="button"
                onClick={() => onNewMeeting(makePrefillWindow(selectedDateObj, 10, 1))}
                className="cb-btn cb-btn-sm mt-3"
              >
                <Plus size={13} /> Add event here
              </button>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
