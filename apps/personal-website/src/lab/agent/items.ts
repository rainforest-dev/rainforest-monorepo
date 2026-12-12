import type {
  ResolvedExperience,
  ResolvedProject,
} from '@rainforest-dev/personal-data';

import type { LabItem } from './explorer';

const period = (start: Date, end?: Date) =>
  `${start.getFullYear()} – ${end ? end.getFullYear() : 'now'}`;

const experience = (
  kind: 'work' | 'education',
  entry: ResolvedExperience,
): LabItem => ({
  id: `${kind}:${entry.id}`,
  kind,
  title: entry.position,
  organization: entry.organization.name,
  year: entry.startAt.getFullYear(),
  period: period(entry.startAt, entry.endAt),
  technologies: entry.technologies,
});

/** The profile's records as the lab's explorer lists them. `caseStudyHref` links a project that has a page. */
export function labItems(
  work: readonly ResolvedExperience[],
  education: readonly ResolvedExperience[],
  projects: readonly ResolvedProject[],
  caseStudyHref: (slug: string) => string | undefined,
): LabItem[] {
  return [
    ...work.map((entry) => experience('work', entry)),
    ...education.map((entry) => experience('education', entry)),
    ...projects.map((project): LabItem => {
      const href = caseStudyHref(project.id.split('/').pop() ?? project.id);
      return {
        id: `project:${project.id}`,
        kind: 'project',
        title: project.name,
        organization: project.organization.name,
        year: project.startAt.getFullYear(),
        period: String(project.startAt.getFullYear()),
        technologies: project.technologies,
        ...(href && { href }),
      };
    }),
  ];
}
