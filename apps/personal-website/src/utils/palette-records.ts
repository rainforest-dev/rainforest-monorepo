import type {
  ResolvedExperience,
  ResolvedProject,
  ResolvedSkill,
} from '@rainforest-dev/personal-data';

import type { Searchable } from './search';

export interface PalettePost {
  id: string;
  data: { title: string; tags: string[] };
}

export interface PaletteSources {
  experiences: ResolvedExperience[];
  projects: ResolvedProject[];
  skills: ResolvedSkill[];
  posts: PalettePost[];
  /** Whether a project slug has a case study page. Without one a project links to the index. */
  hasCaseStudy?: (slug: string) => boolean;
}

// /portfolio/<slug> exists only for case studies (getStaticPaths), so any other project would 404.
const projectHref = (slug: string, hasCaseStudy: (slug: string) => boolean) =>
  hasCaseStudy(slug) ? `/portfolio/${slug}` : '/portfolio';

export function buildPaletteRecords({
  experiences,
  projects,
  skills,
  posts,
  hasCaseStudy = () => true,
}: PaletteSources): Searchable[] {
  return [
    ...experiences.map((experience) => ({
      id: `experience/${experience.id}`,
      kind: 'experience' as const,
      title: `${experience.position} · ${experience.organization.name}`,
      keywords: experience.technologies,
      href: '/resume',
    })),
    ...projects.map((project) => ({
      id: `project/${project.id}`,
      kind: 'project' as const,
      title: project.name,
      keywords: project.technologies,
      href: projectHref(project.id.split('/').pop() ?? '', hasCaseStudy),
    })),
    ...skills.map((skill) => ({
      id: `skill/${skill.id}`,
      kind: 'skill' as const,
      title: skill.name,
      keywords: skill.tags,
      href: '/#skills',
    })),
    ...posts.map((post) => ({
      id: `post/${post.id}`,
      kind: 'post' as const,
      title: post.data.title,
      keywords: post.data.tags,
      href: `/blog/${post.id}`,
    })),
  ];
}
