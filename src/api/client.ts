import type {
  ClipCountOption,
  ClipDurationRange,
  DashboardStats,
  ExportJob,
  ExportResolution,
  GeneratedClip,
  StudioCapabilities,
  StudioProject,
  YouTubeInspectResult,
} from "../../shared/types.ts";

async function parseError(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string; message?: string };
    return data.error || data.message || `Lỗi máy chủ (${res.status})`;
  } catch {
    return `Lỗi máy chủ (${res.status})`;
  }
}

export async function fetchCapabilities(): Promise<StudioCapabilities> {
  const res = await fetch("/api/capabilities");
  if (!res.ok) throw new Error(await parseError(res));
  return res.json() as Promise<StudioCapabilities>;
}

export async function fetchProjects(): Promise<{
  projects: StudioProject[];
  stats: DashboardStats;
}> {
  const res = await fetch("/api/projects");
  if (!res.ok) throw new Error(await parseError(res));
  return res.json() as Promise<{ projects: StudioProject[]; stats: DashboardStats }>;
}

export async function fetchProject(id: string): Promise<StudioProject> {
  const res = await fetch(`/api/projects/${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error(await parseError(res));
  return res.json() as Promise<StudioProject>;
}

export async function deleteProject(id: string): Promise<void> {
  const res = await fetch(`/api/projects/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error(await parseError(res));
}

export async function inspectYouTubeUrl(url: string): Promise<YouTubeInspectResult> {
  const res = await fetch("/api/youtube/inspect", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
  const data = (await res.json()) as Partial<YouTubeInspectResult> & { error?: string };
  if (!res.ok && typeof data.valid !== "boolean") {
    throw new Error(data.error || "Không thể kiểm tra liên kết YouTube.");
  }
  return data as YouTubeInspectResult;
}

export function uploadVideoProject(
  params: {
    file: File;
    name: string;
    rightsConfirmed: boolean;
    clipCountOption: ClipCountOption;
    durationRange: ClipDurationRange;
  },
  onProgress?: (percent: number) => void
): Promise<StudioProject> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append("video", params.file);
    form.append("name", params.name);
    form.append("rightsConfirmed", String(params.rightsConfirmed));
    form.append("clipCountOption", String(params.clipCountOption));
    form.append("durationRange", params.durationRange);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/projects/upload");

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        onProgress?.(Math.round((ev.loaded / ev.total) * 100));
      }
    };

    xhr.onload = () => {
      try {
        const payload = JSON.parse(xhr.responseText) as StudioProject & { error?: string };
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(payload);
        } else {
          reject(new Error(payload.error || "Tải video thất bại."));
        }
      } catch {
        reject(new Error("Phản hồi từ máy chủ không hợp lệ."));
      }
    };

    xhr.onerror = () => reject(new Error("Lỗi kết nối mạng khi tải video lên."));
    xhr.send(form);
  });
}

export async function createTranscriptProject(params: {
  name: string;
  sourceUrl?: string;
  thumbnailUrl?: string;
  transcriptText: string;
  clipCountOption: ClipCountOption;
  durationRange: ClipDurationRange;
  rightsConfirmed: true;
}): Promise<StudioProject> {
  const res = await fetch("/api/projects/transcript", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...params,
      clipCountOption: String(params.clipCountOption),
    }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json() as Promise<StudioProject>;
}

export async function analyzeProject(
  projectId: string,
  options?: {
    clipCountOption?: ClipCountOption;
    durationRange?: ClipDurationRange;
    manualTranscript?: string;
  }
): Promise<StudioProject> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(options ?? {}),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json() as Promise<StudioProject>;
}

export async function saveProject(project: StudioProject): Promise<StudioProject> {
  const res = await fetch(`/api/projects/${encodeURIComponent(project.id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: project.name,
      clips: project.clips,
    }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json() as Promise<StudioProject>;
}

export async function resliceClipSubtitles(
  projectId: string,
  clipId: string,
  startTime: number,
  endTime: number
): Promise<GeneratedClip> {
  const res = await fetch(
    `/api/projects/${encodeURIComponent(projectId)}/clips/${encodeURIComponent(clipId)}/reslice-subtitles`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ startTime, endTime }),
    }
  );
  if (!res.ok) throw new Error(await parseError(res));
  return res.json() as Promise<GeneratedClip>;
}

export async function regenerateCaption(
  projectId: string,
  clipId: string
): Promise<GeneratedClip> {
  const res = await fetch(
    `/api/projects/${encodeURIComponent(projectId)}/clips/${encodeURIComponent(clipId)}/caption`,
    { method: "POST" }
  );
  if (!res.ok) throw new Error(await parseError(res));
  return res.json() as Promise<GeneratedClip>;
}

export async function startSingleExport(
  projectId: string,
  clipId: string,
  resolution: ExportResolution
): Promise<ExportJob> {
  const res = await fetch(
    `/api/projects/${encodeURIComponent(projectId)}/clips/${encodeURIComponent(clipId)}/export`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resolution }),
    }
  );
  if (!res.ok) throw new Error(await parseError(res));
  return res.json() as Promise<ExportJob>;
}

export async function startZipExport(
  projectId: string,
  resolution: ExportResolution
): Promise<ExportJob> {
  const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/export-zip`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ resolution }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json() as Promise<ExportJob>;
}

export async function fetchExportJob(jobId: string): Promise<ExportJob> {
  const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}`);
  if (!res.ok) throw new Error(await parseError(res));
  return res.json() as Promise<ExportJob>;
}
