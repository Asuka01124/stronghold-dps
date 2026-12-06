export function createCombatTimeline<Hit>(initialLastFrame: number) {
  let lastFrame = initialLastFrame
  const attacks = new Set<number>()
  const hits = new Map<number, Hit[]>()

  return {
    extendTo(frame: number) { lastFrame = Math.max(lastFrame, frame) },
    scheduleAttack(frame: number) {
      if (frame <= lastFrame) attacks.add(frame)
    },
    scheduleHit(frame: number, hit: Hit) {
      if (frame > lastFrame) return
      const atFrame = hits.get(frame)
      if (atFrame) atFrame.push(hit)
      else hits.set(frame, [hit])
    },
    run({ onAttack, onHit, onFrame, ended }: {
      onAttack(frame: number): void; onHit(frame: number, hit: Hit): void
      onFrame(frame: number): void; ended(): boolean
    }) {
      for (let frame = 0; frame <= lastFrame && !ended(); frame += 1) {
        const attack = attacks.has(frame)
        if (attack) onAttack(frame)
        const atFrame = hits.get(frame)
        if (atFrame) {
          for (const hit of atFrame) onHit(frame, hit)
          hits.delete(frame)
        }
        if (atFrame || (attack && frame > 0)) onFrame(frame)
      }
    },
  }
}
