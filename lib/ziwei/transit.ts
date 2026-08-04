import { astro } from 'iztro';
import { mapStarType } from './algorithm';
import { BRANCHES } from './constants';
import {
  formatZiweiTargetDate,
  formatZiweiTargetTime,
  getDaXianYearRange,
  getZiweiTargetHourIndex,
  isValidZiweiTargetMoment,
  MAX_LIUNIAN_YEAR,
  MIN_LIUNIAN_YEAR,
} from './time-navigation';
import type { ZiweiTargetMoment } from './time-navigation';
import type {
  BirthInfo,
  SiHua,
  Star,
  ZiweiTransitLayer,
  ZiweiTransitPalace,
  ZiweiTransitScope,
} from './types';

type IztroAstrolabe = ReturnType<typeof astro.bySolar>;
type IztroHoroscope = ReturnType<IztroAstrolabe['horoscope']>;
type IztroHoroscopeItem = IztroHoroscope['decadal'];
type IztroYearlyDecStars = IztroHoroscope['yearly']['yearlyDecStar'];

export type ZiweiTransitRequest =
  | { scope: 'daxian'; startAge: number; endAge?: number }
  | {
      scope: 'liunian';
      targetYear: number;
      targetMonth?: number;
      targetDay?: number;
      targetHour?: number;
      targetMinute?: number;
    }
  | ({ scope: 'liuyue' | 'liuri' | 'liushi' } & ZiweiTargetMoment);

const SI_HUA_ORDER: SiHua[] = ['禄', '权', '科', '忌'];

function createAstrolabe(birthInfo: BirthInfo): IztroAstrolabe {
  const { hour, gender } = birthInfo;
  const year = birthInfo.localMeanSolarYear ?? birthInfo.year;
  const month = birthInfo.localMeanSolarMonth ?? birthInfo.month;
  const day = birthInfo.localMeanSolarDay ?? birthInfo.day;
  return astro.bySolar(
    `${year}-${month}-${day}`,
    hour,
    gender === 'male' ? '男' : '女',
    true,
    'zh-CN',
  );
}

function transitDate(year: number): string {
  // A mid-year date avoids mapping a calendar-year request to the prior lunar year.
  return `${year}-7-1`;
}

function toSiHua(mutagen: readonly string[]): Record<string, SiHua> {
  if (mutagen.length !== SI_HUA_ORDER.length) {
    throw new Error('限运四化数据不完整');
  }

  return mutagen.reduce<Record<string, SiHua>>((result, starName, index) => {
    result[String(starName)] = SI_HUA_ORDER[index];
    return result;
  }, {});
}

function toTransitStar(
  star: NonNullable<IztroHoroscopeItem['stars']>[number][number],
  scope: ZiweiTransitScope,
): Star {
  return {
    name: String(star.name),
    type: mapStarType(String(star.name), String(star.type)),
    scope,
  };
}

function toBranch(earthlyBranch: string): number {
  const branch = BRANCHES.indexOf(earthlyBranch);
  if (branch < 0) throw new Error(`无法识别限运地支：${earthlyBranch}`);
  return branch;
}

function buildPalaces(
  astrolabe: IztroAstrolabe,
  item: IztroHoroscopeItem,
  scope: ZiweiTransitScope,
  yearlyDecStars?: IztroYearlyDecStars,
): ZiweiTransitPalace[] {
  const includeTransitStars = scope === 'daxian' || scope === 'liunian';
  if (
    item.palaceNames.length !== astrolabe.palaces.length ||
    (item.stars && item.stars.length !== astrolabe.palaces.length) ||
    (yearlyDecStars && (
      yearlyDecStars.jiangqian12.length !== astrolabe.palaces.length ||
      yearlyDecStars.suiqian12.length !== astrolabe.palaces.length
    ))
  ) {
    throw new Error('限运十二宫数据不完整');
  }

  const palaces = astrolabe.palaces.map((originPalace, index): ZiweiTransitPalace => ({
    branch: toBranch(String(originPalace.earthlyBranch)),
    name: String(item.palaceNames[index]),
    // iztro 的专业口径以大限、流年流曜为主；月、日、时只取宫位轮转和四化。
    stars: includeTransitStars
      ? (item.stars?.[index] ?? []).map(star => toTransitStar(star, scope))
      : [],
    ...(yearlyDecStars ? {
      jiangqian12: String(yearlyDecStars.jiangqian12[index]),
      suiqian12: String(yearlyDecStars.suiqian12[index]),
    } : {}),
  }));

  if (new Set(palaces.map(palace => palace.branch)).size !== 12) {
    throw new Error('限运十二宫地支重复');
  }
  if (palaces.filter(palace => palace.name === '命宫').length !== 1) {
    throw new Error('限运命宫数据不完整');
  }

  return palaces.sort((left, right) => left.branch - right.branch);
}

function buildLayer(
  item: IztroHoroscopeItem,
  astrolabe: IztroAstrolabe,
  scope: ZiweiTransitScope,
  yearlyDecStars?: IztroYearlyDecStars,
): Pick<
  ZiweiTransitLayer,
  'heavenlyStem' | 'earthlyBranch' | 'palaceBranch' | 'siHua' | 'palaces'
> {
  const palaces = buildPalaces(astrolabe, item, scope, yearlyDecStars);
  const mingPalace = palaces.find(palace => palace.name === '命宫');
  if (!mingPalace) throw new Error('限运命宫数据缺失');

  return {
    heavenlyStem: String(item.heavenlyStem),
    earthlyBranch: String(item.earthlyBranch),
    palaceBranch: mingPalace.branch,
    siHua: toSiHua(item.mutagen),
    palaces,
  };
}

export function generateDaXianTransitLayer(
  birthInfo: BirthInfo,
  startAge: number,
  requestedEndAge?: number,
): ZiweiTransitLayer {
  if (!Number.isInteger(startAge) || (requestedEndAge !== undefined && !Number.isInteger(requestedEndAge))) {
    throw new RangeError('大限年龄格式不正确');
  }

  const astrolabe = createAstrolabe(birthInfo);
  const sourcePalace = astrolabe.palaces.find(palace => palace.decadal.range[0] === startAge);
  if (!sourcePalace) throw new RangeError('找不到对应的大限');

  const [officialStartAge, officialEndAge] = sourcePalace.decadal.range;
  if (requestedEndAge !== undefined && requestedEndAge !== officialEndAge) {
    throw new RangeError('大限年龄区间与命盘不符');
  }

  const [startYear, endYear] = getDaXianYearRange(
    birthInfo.localMeanSolarYear ?? birthInfo.year,
    officialStartAge,
    officialEndAge,
  );
  const horoscope = astrolabe.horoscope(transitDate(startYear), birthInfo.hour);
  if (
    horoscope.decadal.heavenlyStem !== sourcePalace.decadal.heavenlyStem ||
    horoscope.decadal.earthlyBranch !== sourcePalace.decadal.earthlyBranch
  ) {
    throw new Error('大限运限数据与命盘区间不符');
  }

  return {
    key: `daxian:${officialStartAge}-${officialEndAge}`,
    scope: 'daxian',
    label: `${officialStartAge}–${officialEndAge}岁大限 · ${startYear}–${endYear}年`,
    startAge: officialStartAge,
    endAge: officialEndAge,
    ...buildLayer(horoscope.decadal, astrolabe, 'daxian'),
  };
}

export function generateLiunianTransitLayer(
  birthInfo: BirthInfo,
  target: number | ZiweiTargetMoment,
): ZiweiTransitLayer {
  const targetYear = typeof target === 'number' ? target : target.year;
  if (
    !Number.isInteger(targetYear) ||
    targetYear < MIN_LIUNIAN_YEAR ||
    targetYear < birthInfo.year ||
    targetYear > MAX_LIUNIAN_YEAR
  ) {
    throw new RangeError('流年超出支持范围');
  }

  const astrolabe = createAstrolabe(birthInfo);
  const exactTarget = typeof target === 'number' ? null : target;
  if (exactTarget && !isValidZiweiTargetMoment(exactTarget)) {
    throw new RangeError('流年时刻超出支持范围');
  }
  const solarDate = exactTarget ? formatZiweiTargetDate(exactTarget) : transitDate(targetYear);
  const horoscope = astrolabe.horoscope(
    solarDate,
    exactTarget ? getZiweiTargetHourIndex(exactTarget.hour) : birthInfo.hour,
  );
  const nominalAge = horoscope.age.nominalAge;

  return {
    key: exactTarget
      ? `liunian:${solarDate}:${formatZiweiTargetTime(exactTarget)}`
      : `liunian:${targetYear}`,
    scope: 'liunian',
    label: exactTarget
      ? `${solarDate}所在流年 · 虚岁${nominalAge}`
      : `${targetYear}年流年 · 虚岁${nominalAge}`,
    targetYear,
    ...(exactTarget ? {
      targetMonth: exactTarget.month,
      targetDay: exactTarget.day,
      targetHour: exactTarget.hour,
      targetMinute: exactTarget.minute,
      solarDate,
      lunarDate: horoscope.lunarDate,
      timeLabel: formatZiweiTargetTime(exactTarget),
    } : {}),
    nominalAge,
    ...buildLayer(
      horoscope.yearly,
      astrolabe,
      'liunian',
      horoscope.yearly.yearlyDecStar,
    ),
  };
}

const TIMED_SCOPE_LABEL: Record<'liuyue' | 'liuri' | 'liushi', string> = {
  liuyue: '流月',
  liuri: '流日',
  liushi: '流时',
};

function generateTimedTransitLayer(
  birthInfo: BirthInfo,
  scope: 'liuyue' | 'liuri' | 'liushi',
  target: ZiweiTargetMoment,
): ZiweiTransitLayer {
  if (!isValidZiweiTargetMoment(target) || target.year < birthInfo.year) {
    throw new RangeError(`${TIMED_SCOPE_LABEL[scope]}时刻超出支持范围`);
  }

  const astrolabe = createAstrolabe(birthInfo);
  const solarDate = formatZiweiTargetDate(target);
  const horoscope = astrolabe.horoscope(solarDate, getZiweiTargetHourIndex(target.hour));
  const item = horoscope[scope === 'liuyue' ? 'monthly' : scope === 'liuri' ? 'daily' : 'hourly'];
  const timeText = formatZiweiTargetTime(target);
  const label = scope === 'liuyue'
    ? `${horoscope.lunarDate}流月 · ${solarDate}定位`
    : scope === 'liuri'
    ? `${solarDate}流日 · ${horoscope.lunarDate}`
    : `${solarDate} ${timeText}流时 · ${item.earthlyBranch}时`;

  return {
    key: `${scope}:${solarDate}:${timeText}`,
    scope,
    label,
    targetYear: target.year,
    targetMonth: target.month,
    targetDay: target.day,
    targetHour: target.hour,
    targetMinute: target.minute,
    solarDate,
    lunarDate: horoscope.lunarDate,
    timeLabel: `${timeText} · ${item.earthlyBranch}时`,
    nominalAge: horoscope.age.nominalAge,
    ...buildLayer(item, astrolabe, scope),
  };
}

export function generateLiuyueTransitLayer(
  birthInfo: BirthInfo,
  target: ZiweiTargetMoment,
): ZiweiTransitLayer {
  return generateTimedTransitLayer(birthInfo, 'liuyue', target);
}

export function generateLiuriTransitLayer(
  birthInfo: BirthInfo,
  target: ZiweiTargetMoment,
): ZiweiTransitLayer {
  return generateTimedTransitLayer(birthInfo, 'liuri', target);
}

export function generateLiushiTransitLayer(
  birthInfo: BirthInfo,
  target: ZiweiTargetMoment,
): ZiweiTransitLayer {
  return generateTimedTransitLayer(birthInfo, 'liushi', target);
}

export function generateZiweiTransitLayer(
  birthInfo: BirthInfo,
  request: ZiweiTransitRequest,
): ZiweiTransitLayer {
  if (request.scope === 'daxian') {
    return generateDaXianTransitLayer(birthInfo, request.startAge, request.endAge);
  }
  if (request.scope === 'liunian') {
    const hasExactMoment = [request.targetMonth, request.targetDay, request.targetHour, request.targetMinute]
      .every(value => Number.isInteger(value));
    return generateLiunianTransitLayer(birthInfo, hasExactMoment ? {
      year: request.targetYear,
      month: request.targetMonth as number,
      day: request.targetDay as number,
      hour: request.targetHour as number,
      minute: request.targetMinute as number,
    } : request.targetYear);
  }
  return generateTimedTransitLayer(birthInfo, request.scope, request);
}
