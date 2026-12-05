/**
 * Wave 11 LWW-Element-Set CRDT & Optimistic Concurrency Race Engine
 * Exact mathematical parity with AtelierCanvas.Domain.Services.CrdtConvergenceEngine (.NET 10).
 */

export interface CrdtTimestamp {
  lamport: number;
  actorId: string;
}

export interface LwwElementOp {
  kind: 'add' | 'remove';
  elementId: string;
  value?: string;
  lamport: number;
  actorId: string;
}

export interface LwwElementEntry {
  lamport: number;
  actorId: string;
  value?: string;
}

export interface LwwElementSetSnapshot {
  bias: 'add' | 'remove';
  addSet: Record<string, LwwElementEntry>;
  removeSet: Record<string, LwwElementEntry>;
  activeElements: Array<{ elementId: string; value: string; lamport: number; actorId: string }>;
  maxLamport: number;
}

export interface ConcurrencyWriterOutcome {
  writerId: string;
  expectedVersion: number;
  statusCode: 200 | 409;
  resultingVersion: number;
  etag: string;
  reason: string;
}

export interface ConcurrencyRaceSummary {
  initialVersion: number;
  finalVersion: number;
  okCount: number;
  conflictCount: number;
  winnerId: string;
  outcomes: ConcurrencyWriterOutcome[];
}

/**
 * Deterministic total-order comparison on (lamport, actorId) using ordinal UTF-16 order.
 * Returns:
 *   > 0 if a is strictly newer than b
 *   < 0 if a is strictly older than b
 *   = 0 if equal
 */
export function compareLamportClock(a: CrdtTimestamp, b: CrdtTimestamp): number {
  if (a.lamport !== b.lamport) {
    return a.lamport > b.lamport ? 1 : -1;
  }
  if (a.actorId === b.actorId) return 0;
  return a.actorId > b.actorId ? 1 : -1;
}

export function isClockNewer(incoming: CrdtTimestamp, current: CrdtTimestamp): boolean {
  return compareLamportClock(incoming, current) > 0;
}

/**
 * Commutative, associative, idempotent LWW-Element-Set CRDT.
 * Replicas receiving the same set of operations in ANY arbitrary network order
 * strictly converge to the identical active element set.
 */
export class LwwElementSetCrdt {
  readonly bias: 'add' | 'remove';
  private addSet = new Map<string, LwwElementEntry>();
  private removeSet = new Map<string, LwwElementEntry>();
  private maxLamport = 0;

  constructor(bias: 'add' | 'remove' = 'add') {
    this.bias = bias;
  }

  applyOperation(op: LwwElementOp): void {
    if (op.lamport > this.maxLamport) {
      this.maxLamport = op.lamport;
    }

    const targetMap = op.kind === 'add' ? this.addSet : this.removeSet;
    const existing = targetMap.get(op.elementId);
    const candidate: LwwElementEntry = {
      lamport: op.lamport,
      actorId: op.actorId,
      value: op.value,
    };

    if (
      !existing ||
      compareLamportClock(candidate, existing) > 0
    ) {
      targetMap.set(op.elementId, candidate);
    }
  }

  applyBatch(ops: readonly LwwElementOp[]): void {
    for (const op of ops) {
      this.applyOperation(op);
    }
  }

  merge(other: LwwElementSetCrdt): void {
    for (const [id, entry] of other.addSet.entries()) {
      this.applyOperation({
        kind: 'add',
        elementId: id,
        value: entry.value,
        lamport: entry.lamport,
        actorId: entry.actorId,
      });
    }
    for (const [id, entry] of other.removeSet.entries()) {
      this.applyOperation({
        kind: 'remove',
        elementId: id,
        value: entry.value,
        lamport: entry.lamport,
        actorId: entry.actorId,
      });
    }
  }

  has(elementId: string): boolean {
    const added = this.addSet.get(elementId);
    if (!added) return false;
    const removed = this.removeSet.get(elementId);
    if (!removed) return true;

    const cmp = compareLamportClock(added, removed);
    if (cmp > 0) return true;
    if (cmp < 0) return false;
    return this.bias === 'add';
  }

  getActiveElements(): Array<{ elementId: string; value: string; lamport: number; actorId: string }> {
    const result: Array<{ elementId: string; value: string; lamport: number; actorId: string }> = [];
    for (const [id, entry] of this.addSet.entries()) {
      if (this.has(id)) {
        result.push({
          elementId: id,
          value: entry.value ?? id,
          lamport: entry.lamport,
          actorId: entry.actorId,
        });
      }
    }
    result.sort((a, b) => (a.elementId < b.elementId ? -1 : a.elementId > b.elementId ? 1 : 0));
    return result;
  }

  snapshot(): LwwElementSetSnapshot {
    const addObj: Record<string, LwwElementEntry> = {};
    for (const [k, v] of this.addSet.entries()) addObj[k] = { ...v };
    const remObj: Record<string, LwwElementEntry> = {};
    for (const [k, v] of this.removeSet.entries()) remObj[k] = { ...v };

    return {
      bias: this.bias,
      addSet: addObj,
      removeSet: remObj,
      activeElements: this.getActiveElements(),
      maxLamport: this.maxLamport,
    };
  }
}

/**
 * Deterministic twin of the .NET 10 InMemoryDocumentSnapshotStore 6-writer optimistic concurrency race.
 * Guarantees strictly 1x 200 OK winner and (N-1)x 409 Conflict rejections with ETag/If-Match semantics.
 */
export function simulateOptimisticConcurrencyRace(
  initialVersion: number,
  writerIds: readonly string[],
  winnerIndex = 0,
): ConcurrencyRaceSummary {
  const safeWriters = writerIds.length > 0 ? writerIds : ['peer-0', 'peer-1', 'peer-2', 'peer-3', 'peer-4', 'peer-5'];
  const clampedWinner = ((winnerIndex % safeWriters.length) + safeWriters.length) % safeWriters.length;
  const nextVersion = initialVersion + 1;
  const winnerId = safeWriters[clampedWinner];

  const outcomes: ConcurrencyWriterOutcome[] = safeWriters.map((writerId, idx) => {
    if (idx === clampedWinner) {
      return {
        writerId,
        expectedVersion: initialVersion,
        statusCode: 200,
        resultingVersion: nextVersion,
        etag: `"${nextVersion}"`,
        reason: `Committed v${nextVersion} (If-Match "${initialVersion}" matched)`,
      };
    }
    return {
      writerId,
      expectedVersion: initialVersion,
      statusCode: 409,
      resultingVersion: nextVersion,
      etag: `"${nextVersion}"`,
      reason: `OPTIMISTIC_CONCURRENCY_CONFLICT: expected v${initialVersion}, current v${nextVersion}`,
    };
  });

  return {
    initialVersion,
    finalVersion: nextVersion,
    okCount: 1,
    conflictCount: safeWriters.length - 1,
    winnerId,
    outcomes,
  };
}
