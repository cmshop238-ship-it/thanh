import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type { DashboardStats, ExportJob, StudioProject } from "../shared/types.ts";

export const DATA_DIR = path.resolve(process.cwd(), "storage");
export const UPLOADS_DIR = path.join(DATA_DIR, "uploads");
export const THUMBS_DIR = path.join(DATA_DIR, "thumbs");
export const EXPORTS_DIR = path.join(DATA_DIR, "exports");
export const TMP_DIR = path.join(DATA_DIR, "tmp");
const PROJECTS_FILE = path.join(DATA_DIR, "projects.json");

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;

export function ensureStorageDirs(): void {
  for (const dir of [DATA_DIR, UPLOADS_DIR, THUMBS_DIR, EXPORTS_DIR, TMP_DIR]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function isValidId(id: string): boolean {
  return typeof id === "string" && SAFE_ID_RE.test(id);
}

export function generateId(prefix = "cm"): string {
  return `${prefix}_${crypto.randomBytes(6).toString("hex")}`;
}

export function resolveSafePath(baseDir: string, fileName: string): string {
  const baseResolved = path.resolve(baseDir);
  const targetResolved = path.resolve(baseResolved, path.basename(fileName));
  if (!targetResolved.startsWith(baseResolved + path.sep)) {
    throw new Error("Đường dẫn tệp không hợp lệ.");
  }
  return targetResolved;
}

class ProjectStore {
  private projects: Map<string, StudioProject> = new Map();
  private jobs: Map<string, ExportJob> = new Map();
  private loaded = false;

  private ensureLoaded(): void {
    if (this.loaded) return;
    ensureStorageDirs();
    try {
      if (fs.existsSync(PROJECTS_FILE)) {
        const raw = fs.readFileSync(PROJECTS_FILE, "utf8");
        const parsed = JSON.parse(raw) as StudioProject[];
        if (Array.isArray(parsed)) {
          for (const p of parsed) {
            if (p && typeof p.id === "string") {
              this.projects.set(p.id, p);
            }
          }
        }
      }
    } catch {
      this.projects = new Map();
    }
    this.loaded = true;
  }

  private persist(): void {
    ensureStorageDirs();
    const list = Array.from(this.projects.values()).sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
    const tmpFile = `${PROJECTS_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(list, null, 2), "utf8");
    fs.renameSync(tmpFile, PROJECTS_FILE);
  }

  listProjects(): StudioProject[] {
    this.ensureLoaded();
    return Array.from(this.projects.values()).sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  }

  getProject(id: string): StudioProject | undefined {
    this.ensureLoaded();
    return this.projects.get(id);
  }

  saveProject(project: StudioProject): StudioProject {
    this.ensureLoaded();
    const updated: StudioProject = {
      ...project,
      updatedAt: new Date().toISOString(),
    };
    this.projects.set(updated.id, updated);
    this.persist();
    return updated;
  }

  deleteProject(id: string): boolean {
    this.ensureLoaded();
    const existing = this.projects.get(id);
    if (!existing) return false;
    this.projects.delete(id);
    this.persist();

    // Clean up associated media files safely
    const safeRemove = (dir: string, url?: string) => {
      if (!url) return;
      const fileName = path.basename(url);
      try {
        const target = resolveSafePath(dir, fileName);
        if (fs.existsSync(target)) {
          fs.unlinkSync(target);
        }
      } catch {
        // Ignore missing/invalid cleanup paths
      }
    };

    safeRemove(UPLOADS_DIR, existing.videoUrl);
    if (existing.thumbnailUrl?.startsWith("/media/thumbs/")) {
      safeRemove(THUMBS_DIR, existing.thumbnailUrl);
    }
    for (const clip of existing.clips) {
      safeRemove(EXPORTS_DIR, clip.exportInfo?.downloadUrl);
    }
    return true;
  }

  getStats(): DashboardStats {
    this.ensureLoaded();
    const list = this.listProjects();
    let totalShorts = 0;
    let exportedShorts = 0;
    let estimatedMinutesSaved = 0;

    for (const p of list) {
      const clipCount = p.clips.length;
      totalShorts += clipCount;
      exportedShorts += p.clips.filter((c) => c.exportInfo?.status === "done").length;
      if (clipCount > 0) {
        // Realistic estimate: ~22 minutes saved per AI-selected, subtitled & formatted short
        estimatedMinutesSaved += clipCount * 22;
      }
    }

    return {
      totalVideos: list.length,
      totalShorts,
      exportedShorts,
      estimatedMinutesSaved,
    };
  }

  createJob(job: ExportJob): ExportJob {
    this.jobs.set(job.id, job);
    return job;
  }

  getJob(id: string): ExportJob | undefined {
    return this.jobs.get(id);
  }

  updateJob(id: string, patch: Partial<ExportJob>): ExportJob | undefined {
    const existing = this.jobs.get(id);
    if (!existing) return undefined;
    const next = { ...existing, ...patch };
    this.jobs.set(id, next);
    return next;
  }
}

export const store = new ProjectStore();
