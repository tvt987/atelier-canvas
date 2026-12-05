namespace AtelierCanvas.Domain.Services;

public sealed record LwwElementOp(
    string Kind,
    string ElementId,
    string? Value,
    long Lamport,
    string ActorId
);

public sealed record LwwElementEntry(
    long Lamport,
    string ActorId,
    string? Value
);

public sealed record LwwActiveElement(
    string ElementId,
    string Value,
    long Lamport,
    string ActorId
);

public sealed record LwwConvergenceResponse(
    string Bias,
    IReadOnlyList<LwwActiveElement> ActiveElements,
    long MaxLamport
);

/// <summary>
/// Deterministic Lamport Logical Clock & Commutative/Idempotent LWW-Element-Set CRDT.
/// Exact mathematical parity with src/engines/crdtEngine.ts and src/engines/collabSyncEngine.ts.
/// </summary>
public static class CrdtConvergenceEngine
{
    public static int CompareLamportClock(long lamportA, string actorA, long lamportB, string actorB)
    {
        if (lamportA != lamportB)
        {
            return lamportA > lamportB ? 1 : -1;
        }
        return Math.Sign(string.CompareOrdinal(actorA, actorB));
    }

    public static bool IsIncomingPatchNewer(long inLamport, string inActor, long curLamport, string curActor) =>
        CompareLamportClock(inLamport, inActor, curLamport, curActor) > 0;

    public static LwwConvergenceResponse ConvergeLwwElementSet(
        IEnumerable<LwwElementOp> operations,
        string bias = "add")
    {
        var normalizedBias = string.Equals(bias, "remove", StringComparison.OrdinalIgnoreCase)
            ? "remove"
            : "add";

        var addSet = new Dictionary<string, LwwElementEntry>(StringComparer.Ordinal);
        var removeSet = new Dictionary<string, LwwElementEntry>(StringComparer.Ordinal);
        long maxLamport = 0;

        foreach (var op in operations)
        {
            if (op.Lamport > maxLamport) maxLamport = op.Lamport;
            var target = string.Equals(op.Kind, "remove", StringComparison.OrdinalIgnoreCase)
                ? removeSet
                : addSet;

            var candidate = new LwwElementEntry(op.Lamport, op.ActorId, op.Value);
            if (!target.TryGetValue(op.ElementId, out var existing) ||
                CompareLamportClock(candidate.Lamport, candidate.ActorId, existing.Lamport, existing.ActorId) > 0)
            {
                target[op.ElementId] = candidate;
            }
        }

        var active = new List<LwwActiveElement>();
        foreach (var (elementId, added) in addSet)
        {
            var isPresent = true;
            if (removeSet.TryGetValue(elementId, out var removed))
            {
                var cmp = CompareLamportClock(added.Lamport, added.ActorId, removed.Lamport, removed.ActorId);
                isPresent = cmp > 0 || (cmp == 0 && normalizedBias == "add");
            }

            if (isPresent)
            {
                active.Add(new LwwActiveElement(
                    ElementId: elementId,
                    Value: added.Value ?? elementId,
                    Lamport: added.Lamport,
                    ActorId: added.ActorId
                ));
            }
        }

        active.Sort(static (a, b) => string.CompareOrdinal(a.ElementId, b.ElementId));
        return new LwwConvergenceResponse(normalizedBias, active, maxLamport);
    }
}
