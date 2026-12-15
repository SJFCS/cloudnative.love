const DESKTOP_COLUMNS = 12;

export function buildResumeBentoLayout(count) {
  if (!Number.isInteger(count) || count < 0) {
    throw new TypeError("Resume bento count must be a non-negative integer.");
  }

  const placements = Array.from({ length: count });
  const fullGroups = Math.floor(count / 5);
  let rowStart = 1;

  for (let group = 0; group < fullGroups; group += 1) {
    const baseIndex = group * 5;
    const bigOnLeft = group % 2 === 0;
    const bigColumn = bigOnLeft ? 1 : 7;
    const smallColumn = bigOnLeft ? 7 : 1;

    placements[baseIndex] = {
      index: baseIndex,
      colStart: bigColumn,
      colSpan: 6,
      rowStart,
      rowSpan: 2,
      contain: false,
    };
    placements[baseIndex + 1] = smallPlacement(baseIndex + 1, smallColumn, rowStart);
    placements[baseIndex + 2] = smallPlacement(baseIndex + 2, smallColumn + 3, rowStart);
    placements[baseIndex + 3] = smallPlacement(baseIndex + 3, smallColumn, rowStart + 1);
    placements[baseIndex + 4] = smallPlacement(baseIndex + 4, smallColumn + 3, rowStart + 1);
    rowStart += 2;
  }

  const remainder = count % 5;
  const baseIndex = fullGroups * 5;

  if (remainder === 1) {
    placements[baseIndex] = {
      index: baseIndex,
      colStart: 1,
      colSpan: DESKTOP_COLUMNS,
      rowStart,
      rowSpan: 2,
      contain: true,
    };
  } else if (remainder === 2) {
    placements[baseIndex] = {
      index: baseIndex,
      colStart: 1,
      colSpan: 6,
      rowStart,
      rowSpan: 2,
      contain: false,
    };
    placements[baseIndex + 1] = {
      index: baseIndex + 1,
      colStart: 7,
      colSpan: 6,
      rowStart,
      rowSpan: 2,
      contain: false,
    };
  } else if (remainder === 3) {
    for (let offset = 0; offset < 3; offset += 1) {
      placements[baseIndex + offset] = {
        index: baseIndex + offset,
        colStart: 1 + offset * 4,
        colSpan: 4,
        rowStart,
        rowSpan: 1,
        contain: false,
      };
    }
  } else if (remainder === 4) {
    for (let offset = 0; offset < 4; offset += 1) {
      placements[baseIndex + offset] = {
        index: baseIndex + offset,
        colStart: 1 + offset * 3,
        colSpan: 3,
        rowStart,
        rowSpan: 1,
        contain: false,
      };
    }
  }

  return placements;
}

function smallPlacement(index, colStart, rowStart) {
  return {
    index,
    colStart,
    colSpan: 3,
    rowStart,
    rowSpan: 1,
    contain: false,
  };
}
