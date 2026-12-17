import { usePlus } from './plus'

/**
 * L'étiquette des options réservées à Lacet+ : toucher sans savoir menait à la
 * page d'offre, par surprise. Rien pour qui a Lacet+ (abonné, bêta, SideStore),
 * ni tant que l'iPhone n'a pas dit d'où vient l'app : elle clignoterait à
 * l'ouverture.
 */
export default function PlusTag() {
  const { active, channel } = usePlus()
  return active || !channel ? null : <span className="plustag">Lacet+</span>
}
