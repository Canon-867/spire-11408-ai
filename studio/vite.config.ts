/// <reference types="vitest/config" />
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Fallback static data bridge for `/data/*`:
 * 1. If `studio/public/data/...` already exists, Vite's built-in `publicDir` serves it directly.
 * 2. Otherwise, falls back to repo-level `../data/...` and `../runs/...` during dev & preview,
 *    and synthesizes `/data/runs/manifest.json` from `../runs/*.run_log.json` when missing.
 */
function repoDataFallbackPlugin(): Plugin {
  const studioDir = __dirname;
  const repoRoot = path.resolve(studioDir, '..');
  const publicDataDir = path.join(studioDir, 'public', 'data');
  const repoDataDir = path.join(repoRoot, 'data');
  const repoRunsDir = path.join(repoRoot, 'runs');

  const serveJson = (res: ServerResponse, payload: string | Buffer) => {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(payload);
  };

  const buildManifestFromRunsDir = (): string | null => {
    if (!fs.existsSync(repoRunsDir)) return null;
    const files = fs
      .readdirSync(repoRunsDir)
      .filter((f) => f.endsWith('.run_log.json'))
      .sort();

    const runs = files
      .map((filename) => {
        try {
          const full = path.join(repoRunsDir, filename);
          const parsed = JSON.parse(fs.readFileSync(full, 'utf-8')) as Record<string, unknown>;
          const summary = (parsed.summary ?? {}) as Record<string, unknown>;
          return {
            run_id: parsed.run_id ?? filename.replace(/\.run_log\.json$/, ''),
            filename,
            url: `/data/runs/${filename}`,
            schema_version: parsed.schema_version ?? '0.2.0',
            profile_id: parsed.profile_id ?? 'steady_red',
            profile_name: parsed.profile_name ?? filename,
            archetype: parsed.archetype ?? 'steady',
            target_school_id: parsed.target_school_id ?? 'zju_cs_11408',
            target_school_name:
              parsed.target_school_name ?? '浙江大学（计算机科学与技术 / 11408）',
            seed: parsed.seed ?? 2026,
            candidate_id: parsed.candidate_id,
            exam_year_difficulty: parsed.exam_year_difficulty,
            admitted: summary.admitted,
            final_total_score: summary.final_total_score,
            pre_exam_win_rate: summary.pre_exam_win_rate,
          };
        } catch {
          return null;
        }
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    return JSON.stringify({
      schema_version: '0.2.0',
      generated_by: 'vite-repo-fallback',
      runs,
    });
  };

  const middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const rawUrl = (req.url ?? '').split('?')[0];
    if (rawUrl.startsWith('/assets/art/') && rawUrl.endsWith('.webp')) {
      const fileName = path.basename(rawUrl);
      const artFile = path.join(studioDir, 'public', 'assets', 'art', fileName);
      if (fs.existsSync(artFile) && fs.statSync(artFile).isFile()) {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'image/webp');
        res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
        res.end(fs.readFileSync(artFile));
        return;
      }
    }

    if (!rawUrl.startsWith('/data/')) {
      next();
      return;
    }

    const rel = rawUrl.slice('/data/'.length);
    const safeRel = path.normalize(rel).replace(/^(\.\.(\/|\\|$))+/, '');

    const inPublic = path.join(publicDataDir, safeRel);
    if (fs.existsSync(inPublic) && fs.statSync(inPublic).isFile()) {
      if (inPublic.endsWith('.json')) {
        serveJson(res, fs.readFileSync(inPublic));
        return;
      }
      next();
      return;
    }

    const inRepoData = path.join(repoDataDir, safeRel);
    if (fs.existsSync(inRepoData) && fs.statSync(inRepoData).isFile()) {
      serveJson(res, fs.readFileSync(inRepoData));
      return;
    }

    if (safeRel === 'runs/manifest.json') {
      const manifestJson = buildManifestFromRunsDir();
      if (manifestJson) {
        serveJson(res, manifestJson);
        return;
      }
    }

    if (safeRel.startsWith('runs/')) {
      const runFile = path.basename(safeRel);
      const inRepoRuns = path.join(repoRunsDir, runFile);
      if (fs.existsSync(inRepoRuns) && fs.statSync(inRepoRuns).isFile()) {
        serveJson(res, fs.readFileSync(inRepoRuns));
        return;
      }
    }

    next();
  };

  return {
    name: 'spire-repo-data-fallback',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), repoDataFallbackPlugin()],
  optimizeDeps: {
    include: ['three', 'lucide-react'],
  },
  server: {
    port: 5173,
    allowedHosts: true,
    fs: {
      allow: [path.resolve(__dirname, '..')],
    },
  },
  preview: {
    port: 5173,
    allowedHosts: true,
  },
  test: {
    environment: 'jsdom',
    globals: true,
  },
});
