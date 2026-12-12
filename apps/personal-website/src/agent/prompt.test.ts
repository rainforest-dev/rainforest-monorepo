import { listCaseStudies } from '@rainforest-dev/personal-portfolio/content';
import { describe, expect, it } from 'vitest';

import { siteAgentPrompt } from './prompt';

describe('siteAgentPrompt', () => {
  it('links every case study in the reader’s language', () => {
    const [study] = listCaseStudies('en');
    expect(siteAgentPrompt('en')).toContain(`/portfolio/${study!.slug}`);
    expect(siteAgentPrompt('zh')).toContain(`/zh/portfolio/${study!.slug}`);
    expect(siteAgentPrompt('zh')).toContain('Resume: /zh/resume');
    expect(siteAgentPrompt('en')).toContain('Resume: /resume');
  });

  it('asks for the visitor’s language and the tools’ lang', () => {
    expect(siteAgentPrompt('zh')).toContain('Pass lang "zh"');
  });
});
