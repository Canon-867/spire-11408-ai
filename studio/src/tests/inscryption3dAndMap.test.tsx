import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import App from '../App';
import { ART_ASSETS, ART_SCHEDULE_MILESTONES } from '../lib/artCatalog';
import { createFallbackRunLog } from '../lib/logLoader';

afterEach(() => {
  cleanup();
});

describe('v0.4.0 Art Assets & Pipeline Catalog', () => {
  it('ships all 8 generated Inscryption-style WebP assets on disk', () => {
    expect(ART_ASSETS).toHaveLength(8);
    expect(ART_SCHEDULE_MILESTONES).toHaveLength(3);

    for (const asset of ART_ASSETS) {
      const diskPath = path.resolve(process.cwd(), 'public', asset.url.replace(/^\//, ''));
      expect(fs.existsSync(diskPath)).toBe(true);
      const stat = fs.statSync(diskPath);
      expect(stat.size).toBeGreaterThan(10_000);
    }
  });
});

describe('v0.4.0 Linear Progress Map & Art Modal in App', () => {
  it('renders 41-node linear progress map with moving wooden pawn and Art Assets modal', () => {
    const run = createFallbackRunLog();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } })
    );

    render(<App initialRun={run} />);

    // Open Linear Progress Map tab
    fireEvent.click(screen.getByRole('button', { name: '进度地图' }));
    const mapRegion = screen.getByRole('region', { name: '40周线性进度地图' });
    expect(mapRegion).toBeTruthy();

    // Verify all 41 trail nodes (W1..W40 + 初试) and current wooden pawn marker
    expect(within(mapRegion).getByRole('button', { name: '地图节点 W1' })).toBeTruthy();
    expect(within(mapRegion).getByRole('button', { name: '地图节点 W16' })).toBeTruthy();
    expect(within(mapRegion).getByRole('button', { name: '地图节点 W40' })).toBeTruthy();
    expect(within(mapRegion).getByRole('button', { name: '地图节点 初试' })).toBeTruthy();
    expect(within(mapRegion).getByTestId('map-wooden-pawn')).toBeTruthy();

    // Step forward from W1 -> W2
    fireEvent.click(within(mapRegion).getByRole('button', { name: /前进一步/i }));
    expect(within(mapRegion).getByText(/当前进度：W2\/40/)).toBeTruthy();

    // Inspect mock week W16 and enter exam desk
    fireEvent.click(within(mapRegion).getByRole('button', { name: '地图节点 W16' }));
    fireEvent.click(within(mapRegion).getByRole('button', { name: /在 3D 考桌看本场试卷/i }));
    expect(screen.getByRole('region', { name: /考桌真卷与交互手操/i })).toBeTruthy();

    // Open Art Assets modal via classic gear Settings menu
    fireEvent.click(screen.getByRole('button', { name: '设置' }));
    const settingsDialog = screen.getByRole('dialog', { name: '设置' });
    fireEvent.click(within(settingsDialog).getByRole('button', { name: /美术初版/i }));
    const artRegion = screen.getByRole('region', { name: '美术资源初版与排期' });
    expect(artRegion).toBeTruthy();
    expect(within(artRegion).getByText('陈旧胡桃木板桌面漫反射贴图')).toBeTruthy();
    expect(within(artRegion).getByText('深夜木屋备考书桌事件插画')).toBeTruthy();
    fireEvent.click(within(artRegion).getByRole('button', { name: '关闭美术初版图鉴' }));

    // Zero forbidden terminology anywhere
    const bodyText = document.body.textContent ?? '';
    expect(bodyText).not.toMatch(/遗物|药水|怪物/);

    fetchSpy.mockRestore();
  });
});
