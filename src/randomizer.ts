const UINT32_RANGE = 0x100000000; // 2^32
const POOL_SIZE = 1024;

class CsprngPool {
  private readonly buffer = new Uint32Array(POOL_SIZE);
  private index = POOL_SIZE;

  private getCrypto(): Crypto {
    const cryptoObj = globalThis.crypto;
    if (cryptoObj === undefined || typeof cryptoObj.getRandomValues !== "function") {
      throw new Error(
        "Web Crypto API (crypto.getRandomValues) is unavailable in this runtime."
      );
    }
    return cryptoObj;
  }

  public nextUint32(): number {
    if (this.index >= POOL_SIZE) {
      this.getCrypto().getRandomValues(this.buffer);
      this.index = 0;
    }
    const value = this.buffer[this.index]!;
    this.index += 1;
    return value;
  }

  /**
   * Rejection-sampled uniform integer in `[0, max)` using `crypto.getRandomValues`.
   * Eliminates modulo bias across all `max` in `[1, 2^32]`.
   */
  public nextIntBelow(max: number): number {
    if (!Number.isInteger(max) || max <= 0 || max > UINT32_RANGE) {
      throw new RangeError(`max must be an integer in [1, ${UINT32_RANGE}], got ${max}`);
    }
    if (max === 1) {
      return 0;
    }
    const limit = Math.floor(UINT32_RANGE / max) * max;
    while (true) {
      const candidate = this.nextUint32();
      if (candidate < limit) {
        return candidate % max;
      }
    }
  }
}

const defaultRng = new CsprngPool();

/**
 * Return a new shuffled copy of `items` using Fisher-Yates backed by
 * rejection-sampled `crypto.getRandomValues` (zero modulo bias, non-mutating).
 */
export function shuffleCsprng<T>(items: readonly T[]): T[] {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = defaultRng.nextIntBelow(i + 1);
    const tmp = result[i]!;
    result[i] = result[j]!;
    result[j] = tmp;
  }
  return result;
}

export interface SplitTeamsByCountOptions {
  /** Number of balanced teams to create (>= 1). */
  teamCount: number;
  maxTeamSize?: undefined;
  /** Shuffle before dealing into teams. Defaults to `true`. */
  shuffle?: boolean;
}

export interface SplitTeamsBySizeOptions {
  teamCount?: undefined;
  /** Maximum number of members per team (>= 1). */
  maxTeamSize: number;
  /** Shuffle before dealing into teams. Defaults to `true`. */
  shuffle?: boolean;
}

export type SplitTeamsOptions = SplitTeamsByCountOptions | SplitTeamsBySizeOptions;

/**
 * Randomly split items into balanced teams whose sizes differ by at most 1.
 */
export function splitRandomTeams<T>(
  items: readonly T[],
  options: SplitTeamsOptions
): T[][] {
  const shouldShuffle = options.shuffle ?? true;
  const hasCount = options.teamCount !== undefined;
  const hasMaxSize = options.maxTeamSize !== undefined;

  if (hasCount === hasMaxSize) {
    throw new Error("Specify exactly one of `teamCount` or `maxTeamSize`.");
  }

  let teamCount: number;
  if (hasCount) {
    if (!Number.isInteger(options.teamCount) || options.teamCount < 1) {
      throw new RangeError("`teamCount` must be a positive integer.");
    }
    teamCount = options.teamCount;
  } else {
    if (!Number.isInteger(options.maxTeamSize) || options.maxTeamSize < 1) {
      throw new RangeError("`maxTeamSize` must be a positive integer.");
    }
    teamCount = items.length === 0 ? 0 : Math.ceil(items.length / options.maxTeamSize);
  }

  if (items.length === 0) {
    return Array.from({ length: teamCount }, () => []);
  }

  const ordered = shouldShuffle ? shuffleCsprng(items) : items.slice();
  const teams: T[][] = Array.from({ length: teamCount }, () => []);

  for (let i = 0; i < ordered.length; i += 1) {
    teams[i % teamCount]!.push(ordered[i]!);
  }

  return teams;
}

export interface SecretSantaOptions {
  /** Directed exclusions `[giver, forbiddenReceiver]`. */
  exclusions?: ReadonlyArray<readonly [string, string]>;
  /** Bidirectional exclusions `[personA, personB]` (neither can draw the other). */
  mutualExclusions?: ReadonlyArray<readonly [string, string]>;
  /** Match participant names in exclusions case-sensitively. Defaults to `true`. */
  caseSensitive?: boolean;
  /** Maximum fast random-shuffle attempts before switching to exact randomized backtracking. */
  maxFastAttempts?: number;
}

export interface SecretSantaAssignment {
  giver: string;
  receiver: string;
}

export class SecretSantaConstraintError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "SecretSantaConstraintError";
  }
}

/**
 * Generate a valid Secret Santa derangement (no self-assignment, bijection) respecting
 * optional directed and mutual exclusion pairs.
 *
 * Uses CSPRNG random derangement sampling first, and automatically falls back to
 * CSPRNG-randomized MRV backtracking when constraints are tight so any solvable
 * constraint graph is guaranteed to succeed.
 */
export function drawSecretSanta(
  participants: readonly string[],
  options: SecretSantaOptions = {}
): SecretSantaAssignment[] {
  const caseSensitive = options.caseSensitive ?? true;
  const maxFastAttempts = options.maxFastAttempts ?? 64;

  const cleaned: string[] = [];
  const keyToIndex = new Map<string, number>();

  for (const raw of participants) {
    const name = raw.trim();
    if (name.length === 0) {
      throw new SecretSantaConstraintError("Participant names cannot be empty.");
    }
    const key = caseSensitive ? name : name.toLowerCase();
    if (keyToIndex.has(key)) {
      throw new SecretSantaConstraintError(`Duplicate participant "${name}".`);
    }
    keyToIndex.set(key, cleaned.length);
    cleaned.push(name);
  }

  const n = cleaned.length;
  if (n < 2) {
    throw new SecretSantaConstraintError(
      "Secret Santa requires at least 2 unique participants."
    );
  }

  // Build forbidden adjacency sets using indices
  const forbidden: Set<number>[] = Array.from({ length: n }, (_, idx) => new Set([idx]));

  const addForbidden = (giverRaw: string, receiverRaw: string): void => {
    const gKey = caseSensitive ? giverRaw.trim() : giverRaw.trim().toLowerCase();
    const rKey = caseSensitive ? receiverRaw.trim() : receiverRaw.trim().toLowerCase();
    const gIdx = keyToIndex.get(gKey);
    const rIdx = keyToIndex.get(rKey);
    if (gIdx !== undefined && rIdx !== undefined) {
      forbidden[gIdx]!.add(rIdx);
    }
  };

  if (options.exclusions !== undefined) {
    for (const [giver, receiver] of options.exclusions) {
      addForbidden(giver, receiver);
    }
  }

  if (options.mutualExclusions !== undefined) {
    for (const [a, b] of options.mutualExclusions) {
      addForbidden(a, b);
      addForbidden(b, a);
    }
  }

  // Quick infeasibility check: every giver must have at least 1 allowed receiver,
  // and every receiver must have at least 1 allowed giver.
  const incomingCount = new Int32Array(n);
  for (let g = 0; g < n; g += 1) {
    if (forbidden[g]!.size >= n) {
      throw new SecretSantaConstraintError(
        `No valid Secret Santa assignment exists: "${cleaned[g]}" has no eligible receivers.`
      );
    }
    for (let r = 0; r < n; r += 1) {
      if (!forbidden[g]!.has(r)) {
        incomingCount[r] = (incomingCount[r] ?? 0) + 1;
      }
    }
  }
  for (let r = 0; r < n; r += 1) {
    if (incomingCount[r] === 0) {
      throw new SecretSantaConstraintError(
        `No valid Secret Santa assignment exists: "${cleaned[r]}" cannot be drawn by anyone.`
      );
    }
  }

  // Phase 1: Fast CSPRNG permutation check (O(n) per attempt, ~37% hit rate when unconstrained)
  const indices = Array.from({ length: n }, (_, i) => i);
  for (let attempt = 0; attempt < maxFastAttempts; attempt += 1) {
    const receivers = shuffleCsprng(indices);
    let valid = true;
    for (let g = 0; g < n; g += 1) {
      if (forbidden[g]!.has(receivers[g]!)) {
        valid = false;
        break;
      }
    }
    if (valid) {
      return cleaned.map((giver, g) => ({
        giver,
        receiver: cleaned[receivers[g]!]!
      }));
    }
  }

  // Phase 2: Exact randomized MRV backtracking search for constrained graphs
  const allowed: number[][] = Array.from({ length: n }, (_, g) => {
    const candidates: number[] = [];
    for (let r = 0; r < n; r += 1) {
      if (!forbidden[g]!.has(r)) {
        candidates.push(r);
      }
    }
    return shuffleCsprng(candidates);
  });

  const assignment = new Int32Array(n).fill(-1);
  const usedReceiver = new Uint8Array(n);

  const solve = (assignedCount: number): boolean => {
    if (assignedCount === n) {
      return true;
    }

    // Pick unassigned giver with Minimum Remaining Values (MRV)
    let bestGiver = -1;
    let bestChoices: number[] | null = null;
    let bestCount = n + 1;

    for (let g = 0; g < n; g += 1) {
      if (assignment[g] !== -1) {
        continue;
      }
      const choices: number[] = [];
      for (const r of allowed[g]!) {
        if (usedReceiver[r] === 0) {
          choices.push(r);
        }
      }
      if (choices.length === 0) {
        return false;
      }
      if (choices.length < bestCount) {
        bestCount = choices.length;
        bestGiver = g;
        bestChoices = choices;
        if (bestCount === 1) {
          break;
        }
      }
    }

    if (bestGiver === -1 || bestChoices === null) {
      return false;
    }

    const randomizedChoices =
      bestChoices.length > 1 ? shuffleCsprng(bestChoices) : bestChoices;

    for (const r of randomizedChoices) {
      assignment[bestGiver] = r;
      usedReceiver[r] = 1;
      if (solve(assignedCount + 1)) {
        return true;
      }
      assignment[bestGiver] = -1;
      usedReceiver[r] = 0;
    }

    return false;
  };

  if (!solve(0)) {
    throw new SecretSantaConstraintError(
      "No valid Secret Santa assignment satisfies all exclusion constraints."
    );
  }

  return cleaned.map((giver, g) => ({
    giver,
    receiver: cleaned[assignment[g]!]!
  }));
}
