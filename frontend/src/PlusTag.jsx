import { usePlus } from './plus'

/**
 * L'étiquette des options réservées à Lacet+ : toucher sans savoir menait à la
 * page d'offre, par surprise. Rien pour qui a Lacet+ (abonné, bêta, SideStore),
 * ni tant que l'iPhone n'a pas dit d'où vient l'app : elle clignoterait à
 * l'ouverture.
 */
export default function PlusTag() {
  const { active, channel } = usePlus()
  return active || !channel ? null : (
    <span className="plustag" role="img" aria-label="Lacet+">
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
        <path d="M5 1v8M1 5h8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </span>
  )
}
