/**
 * 09 · Something new I learned, between MeritHyre and Ayantra: testing and CI/CD. A card, then
 * Azure DevOps (a test-and-release run) and GitHub Actions (a workflow ticking green), each its
 * console screens and then its own UI (scenes/cicd-build.ts).
 */
import { cicdScene } from './cicd-build';

export default cicdScene({
  id: '09-cicd-delivery',
  platforms: [
    ['azure-devops', 'Repos · tests · CI/CD'],
    ['github-actions', 'CI/CD workflows'],
  ],
  // Late afternoon into the sunset, between MeritHyre and Ayantra.
  day: [
    [0, 960],
    [1, 1050],
  ],
  preface: {
    file: 'learned/pipeline.md',
    kicker: 'SOMETHING NEW I LEARNED · CI/CD',
    title: 'Testing & CI/CD',
    about:
      'Every change tested, built and shipped automatically: Azure DevOps for repos, Cypress tests and release pipelines, and GitHub Actions workflows.',
    footer: 'Built, tested and shipped automatically',
  },
});
