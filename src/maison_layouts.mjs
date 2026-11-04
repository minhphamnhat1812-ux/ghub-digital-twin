import source from '../maison_layouts.json' with { type: 'json' };

export function layoutKey(tower, floor) {
  const f = Number(floor);
  if (!Number.isInteger(f)) return null;
  if (tower === 'M') {
    if (f === 13) return 'm13';
    if (f === 20) return 'm20';
    if (f === 35) return 'm35';
    if (f >= 4 && f <= 34) return 'm-standard';
  }
  if (tower === 'P') {
    if (f >= 3 && f <= 19) return 'p-standard';
    if (f === 20) return 'p20';
    if (f === 35) return 'p35';
    if (f >= 21 && f <= 34) return f % 2 ? 'p-odd' : 'p-even';
  }
  return null;
}

export function floorLayout(tower, floor, units) {
  const key = layoutKey(tower, floor);
  if (!key) return null;
  const f = Number(floor), spec = source.plans[key];
  const regions = spec.regions.map(region => {
    const upper = region.slot.startsWith('DP');
    const part = upper ? 'upper' : key === 'p-odd' && ['03', '04'].includes(region.slot) ? 'lower' : 'single';
    const originFloor = upper ? f - 1 : f;
    const slot = upper ? region.slot === 'DP1' ? '03' : '04' : region.slot;
    const unitCode = `${tower}.${String(originFloor).padStart(2, '0')}-${slot}`;
    const unit = units.find(u => u.code === unitCode);
    if (!unit) throw new Error(`Layout ${key} contains an unknown code: ${unitCode}`);
    const levelNet = part === 'upper' ? 129.74 : part === 'lower' ? slot === '03' ? 158.01 : 158.17 : unit.areaNet;
    const levelGross = part === 'upper' ? region.slot === 'DP1' ? 144.85 : 144.86 : part === 'lower' ? 172.11 : unit.areaGross;
    return { ...region, unitCode, part, floor: f, levelNet, levelGross, unitType: unit.type, label: upper ? `${region.slot} · ${unitCode}` : unitCode };
  });
  const title = key.endsWith('35') ? 'Mặt bằng penthouse' : key === 'p-odd' ? 'Duplex · Tầng dưới' : key === 'p-even' ? 'Duplex · Tầng trên' : ['m13', 'm20', 'p20'].includes(key) ? 'Mặt bằng tầng có khu lánh nạn' : 'Mặt bằng tầng điển hình';
  return { ...spec, key, tower, floor: f, title, regions };
}

export const layoutSource = source.source;
