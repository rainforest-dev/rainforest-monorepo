import { listCaseStudies } from '@rainforest-dev/personal-portfolio/content';
import { describe, expect, it } from 'vitest';

import { siteAgentPrompt } from './prompt';
import { siteServerTools } from './tools';

describe('siteAgentPrompt', () => {
  it('links every case study in the reader’s language', () => {
    for (const study of listCaseStudies('en')) {
      expect(siteAgentPrompt('en')).toContain(`/portfolio/${study.slug}`);
      expect(siteAgentPrompt('zh')).toContain(`/zh/portfolio/${study.slug}`);
    }
    expect(siteAgentPrompt('zh')).toContain('Resume: /zh/resume');
    expect(siteAgentPrompt('en')).toContain('Resume: /resume');
  });

  it('asks for the visitor’s language and the tools’ lang', () => {
    expect(siteAgentPrompt('zh')).toContain('Pass lang "zh"');
  });

  it('names only tools the assistant is given', () => {
    const named = siteAgentPrompt('en').match(/\b(?:get|search)_[a-z_]+/g);
    const given = siteServerTools().map((tool) => tool.name);
    expect(named?.length).toBeGreaterThan(0);
    for (const name of named ?? []) expect(given).toContain(name);
  });
});
