import { useState, type FormEvent, type RefObject } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useTranslation } from "react-i18next";
import { ipc } from "@/lib/ipc";
import { parseTimestamp } from "@/lib/markdownToTiptap";
import { bilibiliVideoUrl } from "@/lib/sourceUrl";
import { Button } from "@/ui/button";
import { Modal } from "@/ui/dialog";
import { ErrorNote } from "@/ui/ErrorNote";
import { Timestamp } from "@/ui/marks";

interface OnlineNote {
  ms: number;
  text: string;
}

interface OnlineVideo {
  url: string;
  title: string;
  notes: OnlineNote[];
}

const inputClass = "w-full rounded-md border border-[var(--border-subtle)] bg-[var(--surface-input)] px-3 py-2 text-sm outline-none focus:border-[var(--focus-ring)]";

export function BilibiliOnlineDialog({
  courseId,
  onClose,
  onDownload,
  returnFocusRef,
}: {
  courseId: string;
  onClose: () => void;
  onDownload?: (url: string) => void;
  returnFocusRef: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const key = `bilibili_online_course_${courseId}`;
  const queryKey = ["bilibiliOnline", courseId];
  const [link, setLink] = useState("");
  const [title, setTitle] = useState("");
  const [selected, setSelected] = useState<string>();
  const [clock, setClock] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const saved = useQuery({
    queryKey,
    queryFn: async (): Promise<OnlineVideo[]> => {
      const value = await ipc.settings.get(key);
      return value ? JSON.parse(value) : [];
    },
  });
  const videos = saved.data ?? [];
  const video = videos.find((item) => item.url === selected) ?? videos[0];
  const save = useMutation({
    onMutate: () => client.cancelQueries({ queryKey }),
    mutationFn: (next: OnlineVideo[]) => ipc.settings.set(key, JSON.stringify(next)),
    onSuccess: (_, next) => client.setQueryData(queryKey, next),
  });

  async function saveVideo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);
    const url = bilibiliVideoUrl(link);
    if (!url) {
      setError(t("bilibiliOnline.invalidLink"));
      return;
    }
    const existing = videos.find((item) => item.url === url.href);
    if (!existing || title.trim()) {
      const entry: OnlineVideo = {
        url: url.href,
        title: title.trim() || url.pathname.slice("/video/".length),
        notes: existing?.notes ?? [],
      };
      try {
        await save.mutateAsync(existing
          ? videos.map((item) => item === existing ? entry : item)
          : [...videos, entry]);
      } catch {
        return;
      }
    }
    setSelected(url.href);
    setLink("");
    setTitle("");
    setClock("");
    setNote("");
  }

  async function saveNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!video || !note.trim()) return;
    setError(undefined);
    const label = clock.trim() || "0:00";
    const ms = parseTimestamp(label);
    const hasClockFormat = /^\d{1,3}:\d{2}(?::\d{2})?$/.test(label);
    const isZero = /^0+:00(?::00)?$/.test(label);
    if (!hasClockFormat || (!ms && !isZero)) {
      setError(t("bilibiliOnline.invalidTime"));
      return;
    }
    try {
      await save.mutateAsync(videos.map((item) => item !== video ? item : {
        ...item,
        notes: [...item.notes, { ms, text: note.trim() }].sort((a, b) => a.ms - b.ms),
      }));
      setClock("");
      setNote("");
    } catch {
      // Keep the draft so the user can retry a failed save.
    }
  }

  function play(ms?: number) {
    if (!video) return;
    const url = bilibiliVideoUrl(video.url);
    if (!url) return;
    if (ms !== undefined) url.searchParams.set("t", String(Math.floor(ms / 1000)));
    setError(undefined);
    void openUrl(url.href).catch((failure: unknown) => setError(String(failure)));
  }

  return (
    <Modal
      open
      locked={save.isPending}
      size="xl"
      title={t("bilibiliOnline.title")}
      description={t("bilibiliOnline.hint")}
      onOpenChange={(open) => { if (!open) onClose(); }}
      returnFocusTo={() => returnFocusRef.current}
    >
      {saved.isPending && <p role="status">{t("bilibiliOnline.loading")}</p>}
      {saved.isError && <ErrorNote error={saved.error} onRetry={() => void saved.refetch()} />}
      {saved.isSuccess && (
        <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <div className="space-y-3">
            <form onSubmit={saveVideo} className="space-y-2">
              <label className="block text-sm">
                {t("bilibiliOnline.link")}
                <input className={inputClass} value={link} onChange={(event) => setLink(event.target.value)} autoCapitalize="off" autoCorrect="off" />
              </label>
              <label className="block text-sm">
                {t("bilibiliOnline.name")}
                <input className={inputClass} value={title} onChange={(event) => setTitle(event.target.value)} />
              </label>
              <Button size="sm" type="submit" disabled={!link.trim() || save.isPending}>{t("bilibiliOnline.saveVideo")}</Button>
            </form>
            {video && (
              <label className="block text-sm">
                {t("bilibiliOnline.saved")}
                <select className={inputClass} disabled={save.isPending} value={video.url} onChange={(event) => {
                  setSelected(event.target.value);
                  setClock("");
                  setNote("");
                  setError(undefined);
                }}>
                  {videos.map((item) => (
                    <option key={item.url} value={item.url}>
                      {item.title} · P{new URL(item.url).searchParams.get("p") ?? "1"}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {video && (
            <div className="min-w-0 space-y-3">
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => play()}>{t("bilibiliOnline.play")}</Button>
                {onDownload && <Button size="sm" variant="outline" disabled={save.isPending} onClick={() => onDownload(video.url)}>{t("bilibiliOnline.download")}</Button>}
              </div>
              <form onSubmit={saveNote} className="space-y-2">
                <label className="block text-sm">
                  {t("bilibiliOnline.time")}
                  <input className={inputClass} placeholder="07:10" value={clock} onChange={(event) => setClock(event.target.value)} />
                </label>
                <label className="block text-sm">
                  {t("bilibiliOnline.note")}
                  <textarea className={inputClass} rows={2} value={note} onChange={(event) => setNote(event.target.value)} />
                </label>
                <Button size="sm" type="submit" disabled={!note.trim() || save.isPending}>{t("bilibiliOnline.saveNote")}</Button>
              </form>
              <ul className="space-y-2">
                {video.notes.map((item, index) => (
                  <li key={index} className="flex items-start gap-2 text-sm">
                    <Timestamp ms={item.ms} onSeek={play} className="ca-touch-44 flex-none" />
                    <span className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">{item.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      {(error || save.isError) && <ErrorNote className="mt-3" error={error ?? save.error} />}
      <div className="mt-4 flex justify-end">
        <Button size="sm" variant="outline" disabled={save.isPending} onClick={onClose}>{t("bilibiliOnline.close")}</Button>
      </div>
    </Modal>
  );
}
