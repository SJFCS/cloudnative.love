import type { Composition } from "./render";

export const ogDemoContent = {
  title: "云原生可观测性实践",
  description: "从指标、日志到链路追踪，构建可复用的观测体系。",
  site: "cloudnative.love",
} as const;

export const ogPaletteNames = ["极光蓝", "紫罗兰", "薄荷绿", "珊瑚红", "冰川蓝"] as const;

export const ogDemoVariants: Array<{
  composition: Composition;
  label: string;
  description: string;
  palette: number;
}> = [
  {
    composition: "blueprint",
    label: "蓝图网格",
    description: "细网格、坐标环与工程标注",
    palette: 0,
  },
  {
    composition: "dotMatrix",
    label: "点阵渐变",
    description: "由光晕强度驱动的 halftone 点阵",
    palette: 2,
  },
  {
    composition: "starfield",
    label: "星阵",
    description: "确定性星点、星座连线与星云光晕",
    palette: 4,
  },
  {
    composition: "squareGrid",
    label: "点阵方格",
    description: "疏密渐变的方格阵列与光晕",
    palette: 3,
  },
  {
    composition: "horizon",
    label: "透视网格",
    description: "偏轴消失点、弧形网格与悬浮粒子",
    palette: 1,
  },
  {
    composition: "beams",
    label: "光束",
    description: "分层光带、独立边缘与深度阴影",
    palette: 4,
  },
  {
    composition: "halo",
    label: "径向光晕",
    description: "局部弧环、点状轨道与中心光核",
    palette: 2,
  },
  {
    composition: "network",
    label: "网络节点",
    description: "分散节点、稀疏连线与柔和光晕",
    palette: 3,
  },
  {
    composition: "voronoi",
    label: "沃罗诺伊",
    description: "有机多边形细胞与几何边界",
    palette: 2,
  },
  {
    composition: "particleField",
    label: "粒子场",
    description: "空间深度粒子与流动波面",
    palette: 0,
  },
  {
    composition: "glass",
    label: "玻璃拟态",
    description: "层叠磨砂玻璃与高光边缘",
    palette: 1,
  },
  {
    composition: "waveform",
    label: "声波频谱",
    description: "高低起伏的频谱柱与中心轴",
    palette: 2,
  },
  {
    composition: "oscilloscope",
    label: "示波器波形",
    description: "框内多路信号轨迹与仪器网格",
    palette: 3,
  },
  {
    composition: "crystal",
    label: "晶体结构",
    description: "主晶簇、切面折射与卫星晶格",
    palette: 1,
  },
  {
    composition: "pixelNoise",
    label: "像素噪声",
    description: "块状像素与密度噪声",
    palette: 0,
  },
  {
    composition: "mechanical",
    label: "机械结构",
    description: "多组齿轮、螺栓、轴线与尺寸标注",
    palette: 3,
  },
];
