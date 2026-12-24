type Point = { x: number; y: number };

export type ObservedHand = {
  landmarks: readonly Point[];
  pose?: string;
};

export type DualHandCommand = 'summon' | 'dismiss';

const TOGETHER_HOLD_MS = 420;
const SPREAD_HOLD_MS = 280;
const COMMAND_COOLDOWN_MS = 650;

export function createDualHandInteraction() {
  return {
    togetherSince: undefined as number | undefined,
    spreadSince: undefined as number | undefined,
    summonSent: false,
    dismissSent: false,
    lastCommandAt: Number.NEGATIVE_INFINITY,
  };
}

export function readDualHand(
  state: ReturnType<typeof createDualHandInteraction>,
  hands: readonly ObservedHand[],
  aspectRatio: number,
  reindeerActive: boolean,
  now: number,
): {
  command?: DualHandCommand;
  twoHands: boolean;
  handsTogether: boolean;
  handsSpread: boolean;
} {
  const validHands = hands.filter(hand => hand.landmarks.length >= 21).slice(0, 2);
  if (validHands.length < 2) {
    state.togetherSince = undefined;
    state.spreadSince = undefined;
    state.summonSent = false;
    state.dismissSent = false;
    return { twoHands: false, handsTogether: false, handsSpread: false };
  }

  const aspect = Math.max(0.1, aspectRatio);
  const distance = (a: Point, b: Point) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);
  const measure = (hand: ObservedHand) => {
    const landmarks = hand.landmarks;
    const center = { x: 0, y: 0 };
    for (const index of [0, 5, 9, 13, 17]) {
      center.x += landmarks[index].x;
      center.y += landmarks[index].y;
    }
    center.x /= 5;
    center.y /= 5;
    const wrist = landmarks[0];
    const middleBase = landmarks[9];
    const span = Math.max(distance(wrist, middleBase), 0.035);
    const upright = wrist.y - middleBase.y > span * 0.24;
    return { center, span, upright, pose: hand.pose };
  };

  const first = measure(validHands[0]);
  const second = measure(validHands[1]);
  const averageSpan = (first.span + second.span) / 2;
  const gap = distance(first.center, second.center) / averageSpan;
  const verticalGap = Math.abs(first.center.y - second.center.y) / averageSpan;
  const bothUpright = first.upright && second.upright;
  const bothOpen = first.pose === 'Open_Palm' && second.pose === 'Open_Palm';

  const handsTogether = bothUpright && gap < 1.5 && verticalGap < 0.95;
  const handsSpread = bothOpen || gap > 2.6;
  let command: DualHandCommand | undefined;

  if (reindeerActive) {
    state.togetherSince = undefined;
    state.summonSent = false;
    if (handsSpread) {
      state.spreadSince ??= now;
      if (!state.dismissSent && now - state.spreadSince >= SPREAD_HOLD_MS && now - state.lastCommandAt >= COMMAND_COOLDOWN_MS) {
        command = 'dismiss';
        state.dismissSent = true;
        state.lastCommandAt = now;
      }
    } else {
      state.spreadSince = undefined;
      state.dismissSent = false;
    }
  } else {
    state.spreadSince = undefined;
    state.dismissSent = false;
    if (handsTogether) {
      state.togetherSince ??= now;
      if (!state.summonSent && now - state.togetherSince >= TOGETHER_HOLD_MS && now - state.lastCommandAt >= COMMAND_COOLDOWN_MS) {
        command = 'summon';
        state.summonSent = true;
        state.lastCommandAt = now;
      }
    } else {
      state.togetherSince = undefined;
      state.summonSent = false;
    }
  }

  return { command, twoHands: true, handsTogether, handsSpread };
}
