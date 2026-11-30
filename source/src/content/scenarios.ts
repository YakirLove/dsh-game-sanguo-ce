import type { CityDef, CityId, Equipment, FactionId, OfficerId, PlayerFaction } from '../core/types.ts'
import { CITY_DEFS } from './map.ts'

export type ScenarioId = 'chibi208' | 'hanzhong219' | 'beifa228'
interface ScenarioFaction {
  lordId: OfficerId
  city: CityId
  title: string
  detail: string
  goalHint: string
  color: string
}
export interface ScenarioDef {
  id: ScenarioId
  name: string
  era: string
  year: number
  monthOfYear: number
  defaultSeed: number
  intro: string
  factions: Record<PlayerFaction, ScenarioFaction>
  cities: Record<CityId, Partial<Pick<CityDef, 'faction' | 'troops' | 'food' | 'gold'>>>
  eliminated: FactionId[]
  /** Later scenarios list all serving officers. Unlisted officers without an arrival have retired. */
  garrisons?: Record<CityId, OfficerId[]>
  arrivals: Record<OfficerId, [month: number, city: CityId]>
  equipment: Record<OfficerId, Equipment>
}

const chibi: ScenarioDef = {
  id: 'chibi208', name: '赤壁前夕', era: '建安十三年', year: 208, monthOfYear: 7, defaultSeed: 20807,
  intro: '曹军南望，江东砺兵，刘备驻守新野。执一方军印，逐月派令，直至统一天下。',
  factions: {
    wei: { lordId: '曹操', city: '许昌', title: '北方雄主', detail: '坐拥十六城，根基已稳。调度各城的军政方针，再挥师南下。', goalHint: '挥师南下', color: '#6480bc' },
    shu: { lordId: '刘备', city: '新野', title: '汉室宗亲', detail: '新野一城，良将齐聚。可先取无主的上庸，也可用步兵谋取宛城。', goalHint: '先据上庸', color: '#d66c57' },
    wu: { lordId: '孙权', city: '吴郡', title: '江东之主', detail: '江东六城，隔江对峙。经营后方，择机从庐江或丹阳进军。', goalHint: '北争淮南', color: '#78ab79' },
  },
  cities: {}, eliminated: [], arrivals: {}, equipment: {},
}

const garrisons219 = {
  北平: ['田朔'], 南皮: ['郝平'], 邺: ['曹丕','曹休'], 晋阳: ['梁安'], 上党: ['徐晃'], 濮阳: ['阎圃'],
  陈留: ['程昱'], 许昌: ['曹操','司马懿','贾诩','许褚','荀攸','蒋干','杨修'], 洛阳: ['夏侯惇','曹洪'],
  长安: ['张郃','杜和'], 安定: ['许宣'], 宛: ['于禁','李典'], 谯: ['蔡瑁'], 下邳: ['赵端'], 寿春: ['邓衡'],
  合肥: ['张辽','石钧'], 新野: ['文聘'], 襄阳: ['曹仁','庞德','蒯越'],
  汉中: ['刘备','赵云','魏延','马超','王平'], 成都: ['诸葛亮','法正','黄权','邓芝','简雍'],
  梓潼: ['张飞','黄忠'], 江州: ['严朴'], 鱼复: ['冯济'], 上庸: ['向宁'],
  江陵: ['关羽','关兴','马良','马谡'], 武陵: ['伊籍'], 零陵: ['王威'],
  吴郡: ['孙权','张昭','顾雍','朱然'], 会稽: ['阚泽'], 丹阳: ['徐盛','凌统'], 庐江: ['程普','顾平'],
  柴桑: ['吕蒙','陆逊','周泰'], 豫章: ['丁奉'], 江夏: ['甘宁'], 长沙: ['黄盖'], 南海: ['韩当'],
}
const garrisons228 = {
  北平: ['毌丘俭'], 南皮: ['郝平'], 邺: ['田朔'], 晋阳: ['梁安'], 上党: ['阎圃'], 濮阳: ['蒋干'],
  陈留: ['杜和'], 许昌: ['许褚'], 洛阳: ['曹丕','司马懿','曹真','陈泰','黄权'],
  长安: ['张郃','夏侯霸'], 安定: ['许宣'], 宛: ['曹洪'], 谯: ['李典'], 下邳: ['赵端'], 寿春: ['曹休'],
  合肥: ['石钧'], 新野: ['于禁'], 襄阳: ['文聘'], 上庸: ['邓衡'],
  汉中: ['诸葛亮','赵云','魏延','姜维','王平','马谡'], 成都: ['邓芝','伊籍','简雍'],
  梓潼: ['关兴','张苞'], 江州: ['马忠（蜀）'], 鱼复: ['张嶷'],
  吴郡: ['孙权','张昭','诸葛恪'], 会稽: ['阚泽'], 丹阳: ['顾雍'], 庐江: ['顾平'], 柴桑: ['徐盛'],
  豫章: ['丁奉'], 江夏: ['孙桓'], 长沙: ['王威'], 江陵: ['陆逊','朱然'], 武陵: ['向宁'], 零陵: ['冯济'], 南海: ['严朴'],
}

const arrivals228: ScenarioDef['arrivals'] = {
  曹爽: [1,'许昌'], 邓艾: [2,'长安'], 钟会: [3,'洛阳'], 诸葛瞻: [4,'成都'], 张特: [5,'合肥'],
  滕胤: [6,'吴郡'], 文鸯: [8,'寿春'], 陆抗: [10,'江陵'], 羊祜: [12,'襄阳'], 杜预: [15,'襄阳'], 王濬: [18,'江州'],
}
const arrivals219: ScenarioDef['arrivals'] = {
  张苞: [2,'梓潼'], 孙桓: [3,'吴郡'], 曹真: [4,'洛阳'], '马忠（蜀）': [5,'成都'], 张嶷: [6,'江州'],
  姜维: [7,'汉中'], 诸葛恪: [8,'吴郡'], 夏侯霸: [9,'长安'], 毌丘俭: [10,'北平'], 曹爽: [12,'许昌'],
  诸葛瞻: [13,'成都'], 陈泰: [14,'洛阳'], 钟会: [15,'洛阳'], 邓艾: [16,'长安'], 张特: [18,'合肥'],
  滕胤: [20,'吴郡'], 文鸯: [22,'寿春'], 陆抗: [24,'江夏'], 羊祜: [28,'襄阳'], 杜预: [32,'襄阳'], 王濬: [36,'江州'],
}
function citySetup(shu: string[], wu: string[], troops: Record<string, number>): ScenarioDef['cities'] {
  return Object.fromEntries(CITY_DEFS.map(city => [city.id, {
    faction: shu.includes(city.id) ? 'shu' : wu.includes(city.id) ? 'wu' : 'wei',
    troops: troops[city.id] ?? Math.max(16000, Math.min(city.troops, 32000)),
    gold: Math.max(2400, city.gold), food: Math.max(36000, city.food),
  }]))
}
const centralShu = ['汉中','成都','梓潼','江州','鱼复']
const easternWu = ['吴郡','会稽','丹阳','庐江','柴桑','豫章','江夏','长沙','南海']
const retiredFactions: FactionId[] = ['biao','liuzhang','zhanglu']
const hanzhong: ScenarioDef = {
  id: 'hanzhong219', name: '襄樊汉中', era: '建安二十四年', year: 219, monthOfYear: 7, defaultSeed: 21907,
  intro: '刘备新定汉中，关羽自江陵北望襄阳。孙权已据江夏、长沙，三家沿汉水与长江对峙。',
  factions: {
    wei: { ...chibi.factions.wei, title: '魏王', detail: '曹仁守襄阳，张辽镇合肥。许昌重兵可分援两线。', goalHint: '保住襄阳，牵制江陵' },
    shu: { ...chibi.factions.shu, city: '汉中', title: '汉中王', detail: '汉中与江陵遥相呼应。刘备可争长安，关羽可渡汉水。', goalHint: '稳汉中，取襄阳' },
    wu: { ...chibi.factions.wu, detail: '吕蒙、陆逊屯柴桑。沿江夏西进，或从庐江攻合肥。', goalHint: '据江陵，控长江' },
  },
  cities: citySetup([...centralShu,'上庸','江陵','武陵','零陵'], easternWu, {许昌:105000,长安:60000,合肥:56000,襄阳:56000,汉中:78000,江陵:64000,吴郡:95000,柴桑:60000}),
  eliminated: retiredFactions, garrisons: garrisons219, arrivals: arrivals219,
  equipment: {赵云:{weapon:'青釭剑'},马超:{mount:'健马'},黄忠:{weapon:'汉升弓'},吕蒙:{armor:'铁甲'}},
}
const beifa: ScenarioDef = {
  id: 'beifa228', name: '诸葛亮北伐', era: '建兴六年', year: 228, monthOfYear: 3, defaultSeed: 22803,
  intro: '诸葛亮集兵汉中，向关中发起北伐。魏军扼守长安与安定，吴军在江陵守着蜀汉东门。',
  factions: {
    wei: { ...chibi.factions.wei, lordId:'曹丕', city:'洛阳', title:'魏主', detail:'关中两镇相援。司马懿、曹真可自洛阳向西增兵。', goalHint:'守关中，断蜀道' },
    shu: { ...chibi.factions.shu, lordId:'诸葛亮', city:'汉中', title:'蜀汉丞相', detail:'五城供养北伐军。以汉中为营，先取安定或直逼长安。', goalHint:'出汉中，入关中' },
    wu: { ...chibi.factions.wu, detail:'陆逊守江陵，朱然辅之。十二城的粮兵可支撑沿江北进。', goalHint:'固荆州，争淮南' },
  },
  cities: citySetup(centralShu, [...easternWu,'江陵','武陵','零陵'], {洛阳:105000,长安:75000,安定:45000,合肥:60000,襄阳:65000,上庸:30000,汉中:88000,吴郡:95000,江陵:65000}),
  eliminated: retiredFactions, garrisons: garrisons228, arrivals: arrivals228,
  equipment: {曹丕:{weapon:'倚天剑'},曹真:{weapon:'百炼剑'},夏侯霸:{weapon:'宝剑'},赵云:{weapon:'青釭剑'},姜维:{armor:'铁甲',mount:'骏马'},关兴:{weapon:'青龙偃月刀'},张苞:{weapon:'丈八蛇矛'},陆逊:{weapon:'周郎佩剑'},朱然:{armor:'铁甲'}},
}
export const SCENARIOS: Record<ScenarioId, ScenarioDef> = {chibi208: chibi, hanzhong219: hanzhong, beifa228: beifa}
