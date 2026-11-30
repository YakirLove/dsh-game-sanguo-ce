export interface OfficerTrait {
  id: string
  name: string
  category: 'combat' | 'strategy' | 'domestic'
  summary: string
  detail: string
}

export const TRAITS: Record<string, OfficerTrait> = {
  weizhen: { id: 'weizhen', name: '威震华夏', category: 'combat', summary: '首轮杀伤提高15%。', detail: '首轮杀伤提高15%，克制倍率增至1.35。' },
  wanrendi: { id: 'wanrendi', name: '万人敌', category: 'combat', summary: '每轮杀伤提高10%。', detail: '每轮杀伤提高10%，攻城首轮城防减伤减半。' },
  tuxi: { id: 'tuxi', name: '突袭', category: 'combat', summary: '开战时兵少则每轮杀伤提高18%。', detail: '开战时兵少则每轮杀伤提高18%，否则首轮提高12%。' },
  yishenshidan: { id: 'yishenshidan', name: '一身是胆', category: 'combat', summary: '承伤减少12%。', detail: '承伤减少12%，作战军心最低按60计。' },
  baibuchuanyang: { id: 'baibuchuanyang', name: '百步穿杨', category: 'combat', summary: '弓兵杀伤提高16%。', detail: '弓兵杀伤提高16%，对骑兵的杀伤倍率提高至0.90。' },
  jianxiong: { id: 'jianxiong', name: '雄略', category: 'combat', summary: '每轮杀伤提高8%、承伤减少8%。', detail: '每轮杀伤提高8%、承伤减少8%，训练额外提高3点军心。' },
  jianbi: { id: 'jianbi', name: '坚壁', category: 'combat', summary: '守城时城防提高25点（最高100）。', detail: '守城时城防提高25点（最高100），承伤再减8%。' },
  huoshen: { id: 'huoshen', name: '火神', category: 'strategy', summary: '作战智力按全值计。', detail: '作战智力按全值计，火攻计费减半、首轮杀伤再加10%。' },
  qixi: { id: 'qixi', name: '奇袭', category: 'combat', summary: '攻城忽略40%城防。', detail: '攻城忽略40%城防，首轮杀伤提高10%。' },
  shensuan: { id: 'shensuan', name: '神算', category: 'strategy', summary: '消除己方兵种劣势。', detail: '消除己方兵种劣势，施计时承伤再减5%。' },
  guimou: { id: 'guimou', name: '鬼谋', category: 'strategy', summary: '计策费用减少40钱。', detail: '计策费用减少40钱，每轮承伤减少8%。' },
  wangzuo: { id: 'wangzuo', name: '王佐', category: 'domestic', summary: '开垦、兴商、修城增量提高50%。', detail: '开垦、兴商、修城增量提高50%，征兵上限提高20%。' },
  rende: { id: 'rende', name: '仁德', category: 'domestic', summary: '寻访、追访、招降进度加15。', detail: '寻访、追访、招降进度加15，所募新兵军心为40。' },
  tuntian: { id: 'tuntian', name: '屯田', category: 'domestic', summary: '开垦增量提高40%。', detail: '开垦增量提高40%，驻守时本城月粮产提高10%（同城一次）。' },
}

const officerTraits: Record<string, string> = {
  '关羽': 'weizhen',
  '张飞': 'wanrendi',
  '许褚': 'wanrendi',
  '甘宁': 'wanrendi',
  '文鸯': 'wanrendi',
  '张辽': 'tuxi',
  '马超': 'tuxi',
  '夏侯渊': 'tuxi',
  '庞德': 'tuxi',
  '赵云': 'yishenshidan',
  '周泰': 'yishenshidan',
  '姜维': 'yishenshidan',
  '黄忠': 'baibuchuanyang',
  '夏侯霸': 'baibuchuanyang',
  '曹操': 'jianxiong',
  '曹仁': 'jianbi',
  '徐晃': 'jianbi',
  '于禁': 'jianbi',
  '王平': 'jianbi',
  '张特': 'jianbi',
  '陆抗': 'jianbi',
  '周瑜': 'huoshen',
  '陆逊': 'huoshen',
  '吕蒙': 'qixi',
  '张郃': 'qixi',
  '魏延': 'qixi',
  '邓艾': 'qixi',
  '诸葛亮': 'shensuan',
  '司马懿': 'shensuan',
  '贾诩': 'shensuan',
  '庞统': 'shensuan',
  '法正': 'shensuan',
  '荀攸': 'shensuan',
  '钟会': 'shensuan',
  '程昱': 'guimou',
  '蒯越': 'guimou',
  '黄权': 'guimou',
  '诸葛恪': 'guimou',
  '羊祜': 'guimou',
  '杜预': 'guimou',
  '荀彧': 'wangzuo',
  '张昭': 'wangzuo',
  '鲁肃': 'wangzuo',
  '顾雍': 'wangzuo',
  '陈泰': 'wangzuo',
  '刘备': 'rende',
  '孙权': 'rende',
  '伊籍': 'rende',
  '马良': 'rende',
  '邓芝': 'rende',
  '曹丕': 'tuntian',
  '李典': 'tuntian',
  '马忠（蜀）': 'tuntian',
  '张嶷': 'tuntian',
}

export function officerTrait(id?: string): OfficerTrait | undefined {
  return id ? TRAITS[officerTraits[id]] : undefined
}
