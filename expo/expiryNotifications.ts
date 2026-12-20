/**
 * 비축노트(BeReady) — 유통기한 로컬 알림 예약 규칙 (순수 함수 모음)
 *
 * - 서버 푸시 없이 기기 안에서만 예약되는 로컬 알림입니다.
 * - 유통기한(exp: "YYYY-MM")이 적힌 품목마다
 *     · 만료월 1일 오전 9:00 기준 D-30 (30일 전 오전 9:00)
 *     · 만료월 1일 오전 9:00 기준 D-7  (7일 전 오전 9:00)
 *   로컬 알림 2개를 예약합니다.
 * - 이미 지난 날짜는 건너뛰고, 유통기한이 없는 품목은 예약하지 않습니다.
 * - iOS는 앱당 예약 가능한 로컬 알림이 64개로 제한되어 있어, 날짜가 가까운 순으로
 *   최대 64개만 예약합니다.
 */

export type ExpiryItem = {
  id: string;
  name: string;
  /** 유통기한/점검 예정월 (YYYY-MM) */
  exp: string;
};

export type ExpiryReminderDays = 30 | 7;

export type ExpiryReminderPlan = {
  /** 예약 식별자 (bichuk-exp- 로 시작 → 동기화 시 이 접두사만 지우고 다시 예약) */
  identifier: string;
  /** 알림이 울릴 기기 로컬 시각 */
  date: Date;
  item: ExpiryItem;
  daysBefore: ExpiryReminderDays;
  title: string;
  body: string;
};

export const NOTIFICATION_ID_PREFIX = 'bichuk-exp-';
export const REMINDER_DAYS_BEFORE: readonly ExpiryReminderDays[] = [30, 7];
export const REMINDER_HOUR = 9;
export const MAX_SCHEDULED_NOTIFICATIONS = 64;

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

/** "YYYY-MM-DD HH:mm" (기기 로컬 시간) */
export function formatLocalDateTime(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(
    date.getHours(),
  )}:${pad2(date.getMinutes())}`;
}

/** "YYYY-MM" 문자열을 연·월 숫자로 변환. 형식이 잘못되면 null */
export function parseExpiryMonth(exp: string): { year: number; month: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(String(exp || '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!Number.isInteger(year) || !Number.isInteger(month)) return null;
  if (year < 2000 || year > 2100 || month < 1 || month > 12) return null;
  return { year, month };
}

/**
 * 품목 목록에서 앞으로 울려야 할 유통기한 알림을 계산합니다.
 * 날짜가 가까운 순으로 정렬해 최대 MAX_SCHEDULED_NOTIFICATIONS 개만 돌려줍니다.
 */
export function buildExpiryReminderPlan(
  items: readonly ExpiryItem[],
  now: Date = new Date(),
): ExpiryReminderPlan[] {
  const plans: ExpiryReminderPlan[] = [];
  const seen = new Set<string>();

  for (const item of items) {
    const parsed = parseExpiryMonth(item.exp);
    if (!parsed) continue;

    const itemId = String(item.id ?? '').trim();
    if (!itemId) continue;
    const safeId = itemId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const name = String(item.name ?? '').trim() || '비축 품목';
    const monthLabel = `${parsed.year}년 ${parsed.month}월`;

    // 만료월 1일 오전 9:00 (기기 로컬 시간)
    const monthStart = new Date(parsed.year, parsed.month - 1, 1, REMINDER_HOUR, 0, 0, 0);

    for (const daysBefore of REMINDER_DAYS_BEFORE) {
      const date = new Date(monthStart.getTime());
      date.setDate(date.getDate() - daysBefore);
      date.setHours(REMINDER_HOUR, 0, 0, 0);

      // 이미 지난 날짜(현재 포함)는 건너뜁니다.
      if (date.getTime() <= now.getTime()) continue;

      const identifier = `${NOTIFICATION_ID_PREFIX}${safeId}-d${daysBefore}`;
      if (seen.has(identifier)) continue;
      seen.add(identifier);

      plans.push({
        identifier,
        date,
        item: { id: itemId, name, exp: item.exp },
        daysBefore,
        title: `유통기한 D-${daysBefore} · ${name}`,
        body:
          daysBefore === 30
            ? `${monthLabel} 만료 예정이에요. 한 달 안에 먼저 먹거나 다시 채워 두세요.`
            : `${monthLabel} 만료 예정이에요. 일주일 안에 먼저 챙겨 드세요.`,
      });
    }
  }

  plans.sort(
    (a, b) => a.date.getTime() - b.date.getTime() || a.identifier.localeCompare(b.identifier),
  );
  return plans.slice(0, MAX_SCHEDULED_NOTIFICATIONS);
}
