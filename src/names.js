const SURNAMES = [
  '林', '沈', '苏', '陈', '顾', '陆', '江', '温', '叶', '程',
  '白', '周', '楚', '秦', '许', '裴', '谢', '傅', '宋', '唐',
  '韩', '卫', '祁', '闻', '纪', '孟', '陶', '钟', '阮', '穆',
];

const GIVEN = [
  '岚', '禾', '砚', '舟', '野', '川', '榕', '昭', '宁', '远',
  '溪', '陌', '禾', '瑾', '棠', '序', '临', '微', '朔', '屿',
  '青', '白', '烬', '岑', '回', '知', '棠', '渡', '伽', '初',
  '南', '苓', '泊', '榆', '见', '霁', '蘅', '决', '灯', '岸',
];

const ORG_PREFIX = ['青岚', '石桥', '长河', '北辰', '灰岩', '白榆', '星野', '铜钟', '雾谷', '远岸', '桑林', '河湾'];
const ORG_SUFFIX = ['会', '盟', '族', '团', '契', '社'];

export class NameGenerator {
  constructor(rng) {
    this.rng = rng;
    this.used = new Set();
  }

  agentName() {
    for (let attempt = 0; attempt < 80; attempt += 1) {
      const surname = this.rng.pick(SURNAMES);
      const given = this.rng.pick(GIVEN);
      const name = `${surname}${given}`;
      if (!this.used.has(name)) {
        this.used.add(name);
        return name;
      }
    }
    let i = 2;
    while (this.used.has(`无名·${i}`)) i += 1;
    const name = `无名·${i}`;
    this.used.add(name);
    return name;
  }

  orgName() {
    for (let attempt = 0; attempt < 80; attempt += 1) {
      const name = `${this.rng.pick(ORG_PREFIX)}${this.rng.pick(ORG_SUFFIX)}`;
      if (!this.used.has(name)) {
        this.used.add(name);
        return name;
      }
    }
    let i = 2;
    while (this.used.has(`流民营·${i}`)) i += 1;
    const name = `流民营·${i}`;
    this.used.add(name);
    return name;
  }
}
