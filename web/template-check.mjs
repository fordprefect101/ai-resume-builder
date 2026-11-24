// Renders the sample resume in every template to a standalone HTML page (no browser),
// so each can be printed to PDF and read back by the PDF import.
// Run with: npm run check:templates -- <output folder>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const out = process.argv[2] || 'template-check-out'
mkdirSync(out, { recursive: true })
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })

const item = (fields) => ({ status: 'active', ...fields })
const sample = {
  schemaVersion: 5,
  intake: { status: 'complete', basicsVerified: true },
  inventory: {
    basics: {
      fullName: 'Maya Fernandes', email: 'maya.fernandes@example.com', phone: '+91 98765 43210',
      location: 'Pune, India',
      links: [{ label: 'LinkedIn', url: 'https://linkedin.com/in/mayaf-demo' }],
    },
    skills: ['Python', 'Postgres', 'Redis', 'Docker'],
    sections: {
      experience: { title: 'Experience', items: [
        item({ id: 'exp_a', company: 'Northwind Labs', title: 'Senior Software Engineer', startDate: 'Mar 2022', endDate: 'Present',
          bullets: ['Designed a ledger service that processes two million payments every day', 'Reduced checkout latency from 900 ms to 210 ms'] }),
        item({ id: 'exp_b', company: 'Blue Harbor Systems', title: 'Software Engineer', startDate: 'Jul 2019', endDate: 'Feb 2022',
          bullets: ['Migrated a monolith to twelve services with no downtime'] }),
      ] },
      projects: { title: 'Projects', items: [
        item({ id: 'proj_a', name: 'QueueLite', technologies: ['Go', 'Redis'], bullets: ['Wrote a lightweight job queue with retries'] }),
      ] },
      education: { title: 'Education', items: [
        item({ id: 'edu_a', institution: 'Coastal Institute of Technology', degree: 'Bachelor of Engineering in Computer Science', startDate: '2015', endDate: '2019', score: 'CGPA 8.4' }),
      ] },
      certifications: { title: 'Certifications and licences', items: [
        item({ id: 'cert_a', title: 'AWS Certified Developer', issuer: 'Amazon Web Services', date: '2023' }),
      ] },
      achievements: { title: 'Achievements', items: [] },
      volunteering: { title: 'Volunteering', items: [] },
      publications: { title: 'Publications', items: [] },
      languages: { title: 'Languages', items: [
        item({ id: 'lang_a', title: 'English', level: 'Fluent' }), item({ id: 'lang_b', title: 'Marathi', level: 'Native', abilities: ['speak', 'read', 'write'] }),
      ] },
    },
  },
  resume: {
    title: '', summary: 'Backend engineer who builds reliable payment systems.',
    includedIds: { experience: ['exp_a', 'exp_b'], projects: ['proj_a'], education: ['edu_a'], certifications: ['cert_a'], languages: ['lang_a', 'lang_b'] },
    sectionOrder: ['experience', 'projects', 'education', 'certifications', 'achievements', 'volunteering', 'publications', 'languages'],
  },
  claims: [],
  personalDetails: { dateOfBirth: '04/09/1997', fatherName: 'Anil Fernandes', nationality: 'Indian' },
  declaration: { include: true, text: 'I hereby declare that the information given above is true to the best of my knowledge and belief.', place: 'Pune' },
}

try {
  const { ResumePreview } = await server.ssrLoadModule('/src/components/resume/ResumePreview.tsx')
  const { TEMPLATES } = await server.ssrLoadModule('/src/templates/templates.ts')
  const css = ['src/styles/tokens.css', 'src/styles/base.css', 'src/styles/app.css'].map((f) => readFileSync(f, 'utf8')).join('\n')
  for (const t of TEMPLATES) {
    const html = renderToStaticMarkup(createElement(ResumePreview, { payload: { ...sample, templateId: t.id } }))
    writeFileSync(`${out}/${t.id}.html`, `<!doctype html><meta charset="utf-8"><style>${css}</style><body>${html}</body>`)
  }
  writeFileSync(`${out}/expected.json`, JSON.stringify(sample))
  console.log(`wrote ${TEMPLATES.length} template pages to ${out}`)
} finally {
  await server.close()
}
