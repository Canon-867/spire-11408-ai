import type { Subject } from '../types/schema';

export type ArtAssetStatus = 'v1_ready' | 'planned_p1' | 'planned_p2';

export interface ArtAssetEntry {
  id: string;
  title: string;
  category: '3D 材质贴图' | '牌背与卡牌木刻' | '地图卷轴' | '事件插画';
  url: string;
  resolution: string;
  usage: string;
  status: ArtAssetStatus;
  styleNote: string;
}

export interface ArtScheduleItem {
  phase: 'P0（已完成 · v1 初版）' | 'P1（近期精修排期）' | 'P2（高光打磨排期）';
  title: string;
  deliverables: string;
  status: string;
}

export const ART_ASSETS: ArtAssetEntry[] = [
  {
    id: 'wood_desk_tex',
    title: '陈旧胡桃木板桌面漫反射贴图',
    category: '3D 材质贴图',
    url: '/assets/art/wood_desk_tex.webp',
    resolution: '1024×1024',
    usage: 'Three.js 3D 拼接木板桌面与桌框材质',
    status: 'v1_ready',
    styleNote: '暗褐色木纹、划痕与墨渍，正交无透视畸变，适配点光源实时投影',
  },
  {
    id: 'parchment_map_tex',
    title: '焦边牛皮纸卷轴底纹',
    category: '地图卷轴',
    url: '/assets/art/parchment_map_tex.webp',
    resolution: '1280×720',
    usage: '40 周线性进度地图卷轴 + 3D 桌面横卷底纹',
    status: 'v1_ready',
    styleNote: '焦边做旧羊皮纸、四角复古罗盘暗纹，中间留白供手绘路线与木棋渲染',
  },
  {
    id: 'card_back_art',
    title: '11408 知识卡池木刻牌背',
    category: '牌背与卡牌木刻',
    url: '/assets/art/card_back_art.webp',
    resolution: '512×768',
    usage: '3D 桌面牌堆顶牌 & 美术图鉴牌背展示',
    status: 'v1_ready',
    styleNote: '高反差黑色麻胶版木刻边框，圆规 × 沙漏几何徽记，纯考研器物构图',
  },
  {
    id: 'card_art_math1',
    title: '数学（一）木刻版画卡图',
    category: '牌背与卡牌木刻',
    url: '/assets/art/card_art_math1.webp',
    resolution: '640×480',
    usage: '知识星图/卡组详情页数学一插画',
    status: 'v1_ready',
    styleNote: '黄铜圆规、正二十面体、微积分曲线与钢笔尖，刮板墨线交叉排线',
  },
  {
    id: 'card_art_cs408',
    title: '计算机 408 木刻版画卡图',
    category: '牌背与卡牌木刻',
    url: '/assets/art/card_art_cs408.webp',
    resolution: '640×480',
    usage: '知识星图/卡组详情页 408 专业课插画',
    status: 'v1_ready',
    styleNote: '机械黄铜齿轮、二叉树拓扑与打孔纸带，复古机械刻版风，无霓虹光效',
  },
  {
    id: 'card_art_eng1',
    title: '英语（一）木刻版画卡图',
    category: '牌背与卡牌木刻',
    url: '/assets/art/card_art_eng1.webp',
    resolution: '640×480',
    usage: '知识星图/卡组详情页英语一插画',
    status: 'v1_ready',
    styleNote: '翻开的厚重词典、黄铜放大镜与羽毛墨水瓶，粗犷墨迹刻痕',
  },
  {
    id: 'card_art_politics',
    title: '思想政治木刻版画卡图',
    category: '牌背与卡牌木刻',
    url: '/assets/art/card_art_politics.webp',
    resolution: '640×480',
    usage: '知识星图/卡组详情页政治科目插画',
    status: 'v1_ready',
    styleNote: '古典石拱钟楼、木质讲台与丝带捆扎卷轴，庄重明暗排线',
  },
  {
    id: 'event_art_midnight_desk',
    title: '深夜木屋备考书桌事件插画',
    category: '事件插画',
    url: '/assets/art/event_art_midnight_desk.webp',
    resolution: '1024×576',
    usage: '周抉择卡事件横幅 + 线性地图节点档案插图',
    status: 'v1_ready',
    styleNote: '墨绿银行台灯与摇曳蜡烛照射下的深夜数一书堆，强对比明暗法（Chiaroscuro）',
  },
];

export const SUBJECT_CARD_ART: Record<Subject, string> = {
  math1: '/assets/art/card_art_math1.webp',
  cs408: '/assets/art/card_art_cs408.webp',
  eng1: '/assets/art/card_art_eng1.webp',
  politics: '/assets/art/card_art_politics.webp',
};

export const ART_SCHEDULE_MILESTONES: ArtScheduleItem[] = [
  {
    phase: 'P0（已完成 · v1 初版）',
    title: '核心桌景 PBR 材质 + 四科木刻插画 + 卷轴底图（8 件套）',
    deliverables: 'wood_desk_tex, parchment_map_tex, card_back_art, 四科木刻卡图, 深夜台灯氛围图',
    status: '已接入 3D 桌面、线性地图与星图详情页',
  },
  {
    phase: 'P1（近期精修排期）',
    title: '木板 Normal/Roughness 法线贴图 + 11 子学科细化木刻卡图 + 事件专属插画',
    deliverables: '法线/粗糙度贴图对、高数/线代/概率/DS/CO/OS/CN 独立木刻、6 张核心事件独立版画',
    status: '排期中（待 P0 实机手操反馈后启动）',
  },
  {
    phase: 'P2（高光打磨排期）',
    title: '模考火漆印章纹理 + 动态翻页 Shader + 拟录取金属徽章',
    deliverables: '高模火漆印、纸张边缘透光次表面散射、终局录取红印与战报水印装饰',
    status: '规划中（docs/ART_PIPELINE.md）',
  },
];
