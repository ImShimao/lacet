/**
 * Ce que veut dire la note, seuils compris. La première ouverture n'en dit que
 * trois mots ; qui veut savoir trouve ici les vrais chiffres.
 */
import { t } from './i18n'

// Les seuils du moteur (`safety/gate`, `docs/securite.md`), dits sans jargon. À vélo, on roule sur la
// chaussée : la note y garde ses propres critères.
const GRADE_C = ['C', 'De longs passages. Montrée si tu acceptes toutes les notes, ou s’il n’y a rien de mieux.']
const GRADES = {
  run: [
    ['A', 'Presque rien à surveiller : au plus 5 % du parcours au bord d’une route passante, jamais plus de 300 m d’affilée.'],
    ['B', 'Quelques passages : au plus 15 %, jamais plus de 800 m d’affilée, ou plusieurs traversées non protégées.'],
    GRADE_C,
  ],
  bike: [
    ['A', 'Au plus 1 % du parcours au contact du trafic, et au plus une traversée non protégée.'],
    ['B', 'Au plus 3 % du parcours au contact du trafic, ou plusieurs traversées non protégées.'],
    GRADE_C,
  ],
}

export default function GradesPage({ sport = 'run' }) {
  const bike = sport === 'bike'
  return (
    <section className="gradespage">
      <p>{t('La note ne juge que la sécurité du tracé : ni sa beauté, ni sa longueur, ni son dénivelé.')}</p>
      <ul>
        {GRADES[bike ? 'bike' : 'run'].map(([g, text]) => (
          <li key={g}>
            <span className={`grade grade--${g}`}>{g}</span>
            <span>{t(text)}</span>
          </li>
        ))}
      </ul>
      <p>
        {bike
          ? t('« Au contact du trafic » : une route à 80 km/h ou plus, sans trottoir ni accotement. Autoroutes, voies rapides et tunnels sans trottoir sont écartés d\'office.')
          : t('« Route passante » : on y roule à plus de 30 km/h, et la carte ne confirme pas de trottoir. Autoroutes, voies rapides et tunnels sans trottoir sont écartés d’office.')}
      </p>
    </section>
  )
}
