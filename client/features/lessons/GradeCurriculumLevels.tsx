import Link from 'next/link'
import styles from './grade-curriculum-levels.module.css'
import { getStaffPreviewLevel } from './grade-preview-registry'

type Division = 'A' | 'B' | 'C' | 'D'

export function GradeCurriculumLevels({
  grade,
  division,
}: {
  grade: number
  division?: Division
}) {
  const gradeName = grade === 0 ? 'Kindergarten' : `Class ${grade}`
  const levelCount = grade === 0 ? 6 : 10

  return (
    <section className={styles.section} aria-labelledby="curriculum-levels-title">
      <header className={styles.header}>
        <div>
          <span className={styles.eyebrow}>CURRICULUM</span>
          <h3 id="curriculum-levels-title">{gradeName} levels</h3>
          <p>Staff previews are separate from student publication and never record student progress.</p>
        </div>
        <span className={styles.count}>{levelCount} levels</span>
      </header>

      <div className={styles.grid}>
        {Array.from({ length: levelCount }, (_, index) => {
          const level = index + 1
          const preview = getStaffPreviewLevel(grade, level)
          const href = preview && division ? `${preview.href}?division=${division}` : preview?.href
          const content = (
            <>
              <span className={styles.number} aria-hidden="true">{String(level).padStart(2, '0')}</span>
              <span className={styles.copy}>
                <span className={styles.level}>LEVEL {level}</span>
                <strong>{preview?.title || `Level ${level}`}</strong>
                <span className={styles.description}>{preview?.description || 'The lesson experience is not available for preview yet.'}</span>
              </span>
              <span className={`${styles.status} ${preview ? styles.available : styles.unavailable}`}>
                {preview ? 'Staff preview available' : 'Not available for preview'}
              </span>
            </>
          )

          return href ? (
            <Link
              key={level}
              className={styles.card}
              href={href}
              aria-label={`Preview ${gradeName} Level ${level}: ${preview?.title}`}
            >
              {content}
            </Link>
          ) : (
            <article
              key={level}
              className={`${styles.card} ${styles.disabled}`}
              aria-label={`${gradeName} Level ${level}: not available for preview`}
            >
              {content}
            </article>
          )
        })}
      </div>
    </section>
  )
}
