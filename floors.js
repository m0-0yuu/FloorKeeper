export function rangesFor(metadata) {
    return metadata?.floorKeeperRanges ?? (metadata?.floorKeeperV1 ? [metadata.floorKeeperV1] : []);
}

export function displayFloor(index, ranges) {
    let floor = index;
    for (const { start, end } of ranges) {
        if (floor < start) break;
        floor += end - start + 1;
    }
    return floor;
}

export function mergeRange(ranges, addition) {
    const merged = [];
    for (const range of [...ranges, addition].sort((a, b) => a.start - b.start)) {
        const last = merged.at(-1);
        if (last && range.start <= last.end + 1) last.end = Math.max(last.end, range.end);
        else merged.push({ ...range });
    }
    return merged;
}
