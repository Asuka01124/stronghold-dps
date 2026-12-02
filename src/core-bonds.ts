import { bonds, type Target } from './catalog'
import type { BondSetting } from './calculator'
import type { ElementKind } from './elemental-state'

export const coreBondSettings = {
  sargonCasts: { bond: 'sargonShip', label: '同期开技的萨尔贡干员', unit: '名', max: 25, initial: 1 },
  sargonSand: { bond: 'sargonShip', label: 'Boss 持续受到流沙', advanced: true, initial: true },
  kjeragCold: { bond: 'kjeragShip', label: 'Boss 持续寒冷或冻结', initial: false },
  egirAttack: { bond: 'egirShip', label: '吞噬获得的基础攻击力', unit: '点', max: 9999, initial: 0 },
  kazimierzDeployments: { bond: 'kazimierzShip', label: '已部署干员次数', unit: '次', max: 100, initial: 1 },
  ursusBlock: { bond: 'ursusShip', label: '本体持续阻挡 Boss', advanced: true, initial: false },
  lethaniaMeasures: { bond: 'lethaniaShip', label: '同时参战的小节', unit: '个', max: 20, initial: 0 },
  lethaniaBands: { bond: 'lethaniaShip', label: '同时参战的乐部', unit: '个', max: 20, advanced: true, initial: 0 },
}
export type CoreBondSetting = keyof typeof coreBondSettings
export type CoreBondConditions = Record<CoreBondSetting, number | boolean>
export const defaultCoreBonds = Object.fromEntries(Object.entries(coreBondSettings).map(([id, field]) => [id, field.initial])) as CoreBondConditions

export function readCoreBonds(value: unknown): CoreBondConditions {
  const result = { ...defaultCoreBonds }
  if (!value || typeof value !== 'object') return result
  for (const key of Object.keys(coreBondSettings) as CoreBondSetting[]) {
    const field = coreBondSettings[key]
    const raw = (value as Record<string, unknown>)[key]
    if ('max' in field) {
      if (typeof raw === 'number' && Number.isFinite(raw)) result[key] = Math.round(Math.max(0, Math.min(field.max, raw)))
    } else if (typeof raw === 'boolean') result[key] = raw
  }
  return result
}

export const yanElements: readonly ElementKind[] = ['burn', 'necrosis', 'nervous', 'corrosion']
export type CoreBondHit = { label: string; raw: number; type: '物理' | '法术' | '真实'; weight?: number }

export function createCoreBondModel({ settings, conditions, member, age, fps }: {
  settings: Record<string, BondSetting>; conditions: CoreBondConditions
  member: (id: string) => boolean; age: number; fps: number
}) {
  const active = (id: string, requireMember = true) => {
    const setting = settings[id]
    const bond = bonds[id]
    if (!setting || setting.count < bond.count || (requireMember && !member(id))) return undefined
    const values = bond.values!
    return { values, stacks: setting.stacks, advanced: setting.count >= values.power_bond_char_cnt }
  }
  const yan = active('yanShip')
  const yanField = active('yanShip', false)
  const sargon = active('sargonShip')
  const kjerag = active('kjeragShip')
  const egir = active('egirShip')
  const siracusa = active('siracusaShip')
  const kazimierz = active('kazimierzShip')
  const ursus = active('ursusShip')
  const lethania = active('lethaniaShip')

  const speedUntil = (seconds: number) => Math.max(0, Math.round(seconds * fps))
  const sargonSpeed = sargon ? sargon.values.base_attack_speed * Math.min(sargon.values.max_buff_stack_cnt, Number(conditions.sargonCasts)) : 0
  const sargonUntil = sargonSpeed && sargon ? speedUntil(sargon.values.base_time + sargon.stacks * sargon.values.time_per_stack) : 0
  const siracusaDuration = siracusa ? siracusa.values.base_duration + siracusa.stacks * siracusa.values.duration_per_stack : 0
  const siracusaUntil = siracusa ? speedUntil(siracusaDuration - age) : 0
  const siracusaSpeed = siracusa ? siracusa.values.base_attack_speed + siracusa.stacks * siracusa.values.attack_speed_per_stack : 0
  const bands = lethania?.advanced ? Math.min(lethania.values.summon_cnt_max_2, Number(conditions.lethaniaBands)) : 0
  const measures = lethania ? Math.min((lethania.advanced ? lethania.values.summon_cnt_max_2 : lethania.values.summon_cnt_max_1) - bands,
    Number(conditions.lethaniaMeasures)) : 0
  // 客户端 enemy_9025_aclts 与 enemy_9026_acltm 的攻击、生命流失和乐部光环黑板。
  const summonLifetime = 7 * fps
  const lethaniaAttack = lethania ? lethania.values.atk_base + lethania.stacks * lethania.values.atk_per_stack : 0

  return {
    attackBonus: (yan ? yan.values.atk_base + yan.stacks * yan.values.atk_per_stack : 0)
      + (kazimierz ? Math.min(kazimierz.values.atk_when_born * Number(conditions.kazimierzDeployments),
        kazimierz.values.base_max_atk_when_born + kazimierz.stacks * kazimierz.values.max_atk_when_born_per_stack) : 0)
      + (ursus ? ursus.values.atk_base + ursus.stacks * ursus.values.atk_per_stack : 0) + lethaniaAttack,
    baseAttack: egir ? Number(conditions.egirAttack) : 0,
    speedChanges: [sargonUntil, siracusaUntil, bands ? summonLifetime : 0],
    speedAt: (frame: number) => (frame < sargonUntil ? sargonSpeed : 0)
      + (frame < siracusaUntil ? siracusaSpeed : 0) + (frame < summonLifetime ? bands * 20 : 0),
    damageAt(frame: number) {
      if (!kjerag) return 1
      const { values, stacks, advanced } = kjerag
      const interval = values['bond_eff_kjerag[storm].interval']
      const duration = values['bond_eff_kjerag[storm].base_time'] + stacks * values['bond_eff_kjerag[storm].time_per_stack']
      const elapsed = age + frame / fps
      const wind = advanced && elapsed >= interval && elapsed % interval < duration
      return conditions.kjeragCold || wind ? values.base_ex_damage_scale + stacks * values.ex_damage_scale_per_stack : values.base_damage_scale
    },
    yanInjury: yan?.advanced ? Math.min(yan.values.ex_atk_scale_max,
      yan.values.ex_atk_scale_base + yan.stacks * yan.values.ex_atk_scale_per_stack) : 0,
    breakRecovery: yanField?.advanced ? Math.min(yanField.values.ep_break_recover_speed_max,
      yanField.values.ep_break_recover_speed_base + yanField.stacks * yanField.values.ep_break_recover_speed_per_stack) : 0,
    iberia: iberiaDot(active('iberiaShip')),
    extraAttackHits(frame: number, attack: number): CoreBondHit[] {
      const hits: CoreBondHit[] = []
      if (kazimierz?.advanced && frame < kazimierz.values.ex_damage_duration * fps) {
        hits.push({ label: '卡西米尔 · 真实附伤', type: '真实', raw: attack * Math.min(kazimierz.values.ex_atk_scale_max,
          kazimierz.values.ex_atk_scale_base + kazimierz.stacks * kazimierz.values.ex_atk_scale_per_stack) })
      }
      if (siracusa?.advanced && frame < speedUntil(siracusaDuration + siracusa.values.end_duration - age)) {
        hits.push({ label: '叙拉古 · 真实附伤（期望）', type: '真实',
          raw: siracusa.values.base_damage + siracusa.stacks * siracusa.values.damage_per_stack, weight: siracusa.values.prob })
      }
      return hits
    },
    periodicHits(lastFrame: number, skillFrames: number, attackAt: (frame: number) => number, target: Target) {
      const hits: (CoreBondHit & { frame: number; independent?: boolean })[] = []
      if (sargon?.advanced && conditions.sargonSand && Number(conditions.sargonCasts) > 0 && !target.airborne) {
        const { values, stacks } = sargon
        const prefix = 'act3autochess_bond_eff_sargon_power[tile_buff]'
        const tick = (kind: string, key: string) => values[`${prefix}[${kind}].${key}`]
        for (const [kind, first, interval, end, label] of [
          ['mag_damage', tick('mag_damage', 'first_trigger_interval'), tick('mag_damage', 'interval'), lastFrame, '萨尔贡 · 流沙'],
          ['mag_damage_2', 1, 1, skillFrames, '萨尔贡 · 流沙强化'],
        ] as const) {
          const raw = Math.min(tick(kind, 'magic_damage_max'), tick(kind, 'magic_damage_base') + stacks * tick(kind, 'magic_damage_per_stack'))
          if (interval <= 0) continue
          for (let frame = first * fps; frame <= end; frame += interval * fps) hits.push({ frame, label, type: '法术', raw, independent: true })
        }
      }
      if (ursus?.advanced && conditions.ursusBlock && !target.airborne) {
        const ratio = ursus.values.atk_scale_base + ursus.stacks * ursus.values.atk_scale_per_stack
        for (let frame = fps; frame <= lastFrame; frame += fps) hits.push({ frame, label: '乌萨斯 · 阻挡法伤', type: '法术', raw: attackAt(frame) * ratio })
      }
      for (const [count, attack, label] of [[target.airborne ? 0 : measures, 450, '莱塔尼亚 · 一个小节'],
        [bands, 950, '莱塔尼亚 · 一个乐部']] as const) {
        const raw = attack * (1 + lethaniaAttack)
        for (let frame = 3 * fps; count > 0 && frame <= lastFrame && frame < summonLifetime; frame += 3 * fps) {
          for (let unit = 0; unit < count; unit += 1) hits.push({ frame, label, type: '物理', raw, independent: true })
        }
      }
      return hits
    },
  }
}

function iberiaDot(bond: { stacks: number; advanced: boolean; values: Record<string, number> } | undefined) {
  if (!bond) return undefined
  const { stacks, advanced, values } = bond
  return {
    seconds: values.dot_duration, maxLayers: 10,
    ratio: (values.dot_atk_scale_base + stacks * values.dot_atk_scale_per_stack) * (advanced ? 2 : 1),
  }
}
