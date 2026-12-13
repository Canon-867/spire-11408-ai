import React from 'react';
import { CalendarClock, Palette, X } from 'lucide-react';
import { ART_ASSETS, ART_SCHEDULE_MILESTONES } from '../../lib/artCatalog';

export interface ArtAssetsModalProps {
  onClose: () => void;
}

export const ArtAssetsModal: React.FC<ArtAssetsModalProps> = ({ onClose }) => {
  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center px-3 sm:px-5 pt-[88px] pb-[84px] bg-[#0d0a08]/78 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="region"
        aria-label="美术资源初版与排期"
        className="spire-panel rounded-xl w-full h-full max-w-[1320px] flex flex-col overflow-hidden text-[#f3ede2]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#d4aa5c]/30 bg-[#0d0a08]/90 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-[#d4aa5c]/15 border border-[#d4aa5c]/40 text-[#d4aa5c]">
              <Palette className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#f3ede2]">
                美术风格初版图鉴（《邪恶冥刻》暗黑木刻桌游基调 · v1）
              </h2>
              <div className="text-[11px] text-[#f3ede2]/65">
                已生成并实装 8 套基础 WebP 美术资产（3D 木板材质 / 羊皮卷轴 / 木刻牌背与四科插画 / 深夜木屋台灯氛围）
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭美术初版图鉴"
            className="p-1.5 rounded bg-[#1d1711] hover:bg-[#2a2119] border border-[#d4aa5c]/35 text-[#f3ede2]/85"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto thin-scroll p-4 space-y-5">
          {/* Asset Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {ART_ASSETS.map((asset) => (
              <div
                key={asset.id}
                className="rounded-xl bg-[#140f0b] border border-[#d4aa5c]/25 overflow-hidden flex flex-col"
              >
                <div className="h-36 bg-[#0a0806] border-b border-[#d4aa5c]/20 overflow-hidden">
                  <img
                    src={asset.url}
                    alt={asset.title}
                    className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
                  />
                </div>
                <div className="p-3 space-y-1.5 flex-1 flex flex-col justify-between text-xs">
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="px-1.5 py-0.5 rounded bg-[#d4aa5c]/15 border border-[#d4aa5c]/35 text-[10px] text-[#d4aa5c]">
                        {asset.category}
                      </span>
                      <span className="font-mono text-[10px] text-emerald-300">
                        v1 已实装 · {asset.resolution}
                      </span>
                    </div>
                    <h3 className="mt-1.5 font-bold text-[#f3ede2] leading-snug">{asset.title}</h3>
                    <p className="mt-1 text-[11px] text-[#f3ede2]/70 leading-relaxed">
                      {asset.styleNote}
                    </p>
                  </div>
                  <div className="pt-1.5 border-t border-[#d4aa5c]/15 text-[10px] text-[#d4aa5c]/90">
                    接入位置：{asset.usage}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Pipeline Schedule */}
          <div className="rounded-xl bg-[#0d0a08]/85 border border-[#d4aa5c]/25 p-4 space-y-2.5">
            <div className="text-xs font-bold text-[#d4aa5c] flex items-center gap-1.5">
              <CalendarClock className="w-4 h-4" />
              后续美术制作与精修排期（docs/ART_PIPELINE.md）
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              {ART_SCHEDULE_MILESTONES.map((item) => (
                <div
                  key={item.phase}
                  className="rounded-lg bg-[#16110d] border border-[#d4aa5c]/20 p-3 space-y-1"
                >
                  <div className="font-mono text-[11px] font-bold text-[#d4aa5c]">
                    {item.phase}
                  </div>
                  <div className="font-semibold text-[#f3ede2]">{item.title}</div>
                  <div className="text-[11px] text-[#f3ede2]/70">{item.deliverables}</div>
                  <div className="text-[10px] text-emerald-300/90 pt-1">{item.status}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
