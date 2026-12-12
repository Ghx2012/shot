// 地图注册表：世界构建、主菜单与联机房间共用同一份地图 id
export const MAP_STORAGE_KEY = 'zero-protocol-map';
export const DEFAULT_MAP = 'zero';
export const MAPS = {
  zero: { id: 'zero', name: '黑潮工业港', tagline: '雨夜厂区', accent: '#c8ff52' },
  desert: { id: 'desert', name: '沙漠哨站', tagline: '开阔沙地', accent: '#ffb45c' },
};
export const MAP_IDS = Object.keys(MAPS);

export function normalizeMapId(id) {
  return MAP_IDS.includes(id) ? id : DEFAULT_MAP;
}

export function readMapId() {
  try {
    return normalizeMapId(localStorage.getItem(MAP_STORAGE_KEY));
  } catch {
    return DEFAULT_MAP;
  }
}

export function writeMapId(id) {
  const mapId = normalizeMapId(id);
  try {
    localStorage.setItem(MAP_STORAGE_KEY, mapId);
  } catch {
    // 隐私模式下忽略存储失败
  }
  return mapId;
}
