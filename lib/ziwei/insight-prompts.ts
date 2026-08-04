import type { Palace, Star, ZiweiChart } from './types';

export interface ZiweiInsightDraft {
  readonly label: string;
  readonly prompt: string;
}

export interface ZiweiSelectedStar {
  readonly star: Star;
  readonly palace: Palace;
}

export interface ZiweiSelectedSiHua {
  readonly starName: string;
  readonly siHua: string;
  readonly view: string;
}

const PALACE_ROLES: Record<string, string> = {
  '命宫': '自我表达、性格主轴',
  '兄弟宫': '同辈互动、合作方式',
  '夫妻宫': '关系期待、相处模式',
  '子女宫': '照顾方式、创作与带领',
  '财帛宫': '资源取得、使用方式',
  '疾厄宫': '身心节律、压力反应',
  '迁移宫': '外部环境、移动与适应',
  '交友宫': '社群互动、资源往来',
  '官禄宫': '工作角色、责任表达',
  '田宅宫': '居住、资产与家庭环境',
  '福德宫': '内在节律、恢复方式',
  '父母宫': '父母关系、文书契约',
};

function getViewLabel(viewScope: Palace['viewScope']) {
  if (viewScope === 'daxian') return '大限';
  if (viewScope === 'liunian') return '流年';
  if (viewScope === 'liuyue') return '流月';
  if (viewScope === 'liuri') return '流日';
  if (viewScope === 'liushi') return '流时';
  if (viewScope === 'hecan') return '多层合参';
  return '本命';
}

export function buildPalaceInsightDraft(palace: Palace): ZiweiInsightDraft {
  const majorStars = palace.stars.filter(star => star.type === 'major' && (!star.scope || star.scope === 'origin'));
  const daxianStars = palace.stars.filter(star => star.scope === 'daxian');
  const liunianStars = palace.stars.filter(star => star.scope === 'liunian');
  const starDesc = majorStars.length > 0
    ? majorStars.map(star => `${star.name}${star.siHua ? `化${star.siHua}` : ''}`).join('、')
    : '空宫（借对宫）';
  const daxianStarDesc = daxianStars.length > 0
    ? daxianStars.map(star => star.name).join('、')
    : '无额外大限星曜';
  const liunianStarDesc = liunianStars.length > 0
    ? liunianStars.map(star => star.name).join('、')
    : '无额外流年星曜';
  const transitStars = palace.viewScope === 'daxian' ? daxianStars : liunianStars;
  const transitStarDesc = transitStars.length > 0
    ? transitStars.map(star => star.name).join('、')
    : '无额外岁运星曜';
  const focusPalaceName = palace.viewScope === 'hecan'
    ? palace.liushiName ?? palace.liuriName ?? palace.liuyueName ?? palace.liunianName ?? palace.daxianName ?? palace.name
    : palace.name;
  const role = PALACE_ROLES[focusPalaceName] ?? '当前宫位主题';
  const viewLabel = getViewLabel(palace.viewScope);
  const palaceLocation = palace.viewScope === 'hecan'
    ? `当前按同一地支宫格合参：${[
        `本命【${palace.originName ?? palace.name}】`,
        palace.daxianName ? `大限【${palace.daxianName}】` : '',
        palace.liunianName ? `流年【${palace.liunianName}】` : '',
        palace.liuyueName ? `流月【${palace.liuyueName}】` : '',
        palace.liuriName ? `流日【${palace.liuriName}】` : '',
        palace.liushiName ? `流时【${palace.liushiName}】` : '',
      ].filter(Boolean).join('、')}；原局主星为${starDesc}，大限运曜为${daxianStarDesc}，流年动态曜为${liunianStarDesc}`
    : palace.originName
    ? `当前是${viewLabel}【${palace.name}】，落在本命【${palace.originName}】；原局主星为${starDesc}，${viewLabel}星曜为${transitStarDesc}`
    : `当前是本命【${palace.name}】，主星为${starDesc}`;

  return {
    label: `${viewLabel} · ${focusPalaceName}`,
    prompt: `请重点分析${viewLabel}【${focusPalaceName}】（主管：${role}）。${palace.transitLabel ? `当前时间层为${palace.transitLabel}。` : ''}${palaceLocation}。按以下结构输出：

**【宫位定性】**
${focusPalaceName}在${viewLabel}中的意义，并明确区分本命底盘、大限阶段，以及年、月、日、时由长至短的触发层。

**【主星解读】**
先解释本命主星的基础结构，再分开说明大限运曜、流年动态曜与月日时宫位四化只代表阶段性触发，不把不同层级混写。

**【三方四正联动】**
从当前${viewLabel}宫位出发说明三方四正联动，不把阶段信号说成确定事件。

**【实际建议】**
给出可观察、可复盘的现实建议。`,
  };
}

export function buildStarInsightDraft({ star, palace }: ZiweiSelectedStar): ZiweiInsightDraft {
  const viewLabel = getViewLabel(palace.viewScope);
  const layerLabel = star.scope === 'daxian'
    ? '大限星曜'
    : star.scope === 'liunian'
    ? '流年星曜'
    : '本命星曜';
  const starMeta = [
    star.brightnessLabel ? `庙旺标记为${star.brightnessLabel}` : '',
    star.siHua ? `本层化${star.siHua}` : '',
  ].filter(Boolean).join('，') || '当前盘面未附加庙旺或四化标记';

  return {
    label: `${viewLabel} · ${palace.name} · ${star.name}`,
    prompt: `请重点分析${viewLabel}【${palace.name}】中的【${star.name}】。它在当前盘面属于${layerLabel}，${starMeta}。按以下结构输出：

**【星曜定位】**
说明${star.name}在【${palace.name}】中的传统研读主题，并明确它属于本命底盘还是阶段性岁运信号。

**【盘面依据】**
只结合当前宫位、星曜类型、庙旺与四化等已经提供的盘面信息，不补写未计算的自化、飞化或确定事件。

**【宫位联动】**
说明该星与【${palace.name}】主题及三方四正的阅读关系；数据不足时直接标明边界。

**【现实观察】**
给出可观察、可复盘的问题，不替用户做医疗、投资或重大人生决定。`,
  };
}

export function buildSiHuaInsightDraft(
  chart: ZiweiChart,
  selected: ZiweiSelectedSiHua,
): ZiweiInsightDraft {
  const palaceOfStar = chart.palaces.find(palace =>
    palace.stars.some(star => star.name === selected.starName),
  );
  const palaceName = palaceOfStar?.name ?? '未知宫位';
  const viewLabel = selected.view === 'daxian'
    ? '大限'
    : selected.view === 'liuyue'
    ? '流月'
    : selected.view === 'liuri'
    ? '流日'
    : selected.view === 'liushi'
    ? '流时'
    : '流年';

  return {
    label: `${viewLabel} · ${selected.starName}化${selected.siHua}`,
    prompt: `请分析【${viewLabel}${selected.starName}化${selected.siHua}】的四化触发，按以下结构输出：

**【化${selected.siHua}基本含义】**
说明当前排盘口径中化${selected.siHua}的研读主题，以及${selected.starName}化${selected.siHua}提供了哪些观察线索；不要冒充特定老师原话。

**【落宫影响】**
${selected.starName}化${selected.siHua}落在【${palaceName}】，说明该宫主题可能被怎样强调，并给出可复核的盘面依据。

**【三方四正联动】**
化${selected.siHua}入${palaceName}后，如何与对宫、两个三合宫共同阅读；若当前数据未计算飞星派宫干自化，不得补写自化路径。

**【当前时间层】**
在${viewLabel}时间维度下，此化${selected.siHua}提示哪些阶段主题；不预测确定事件。

**【实际建议】**
基于此四化给出可观察、可复盘的建议。`,
  };
}
