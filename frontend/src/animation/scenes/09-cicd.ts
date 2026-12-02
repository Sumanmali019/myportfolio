/**
 * 09 · Something new I learned, between Klass Online and MeritHyre: cloud engineering. A card,
 * then Azure (an Azure Front Door build-out) and Google Cloud (a Cloud Run rollout), each its
 * console screens and then its own UI (scenes/cicd-build.ts).
 */
import { cicdScene } from './cicd-build';

export default cicdScene({
  id: '09-cicd',
  platforms: [
    ['azure', 'Cloud engineering'],
    ['gcp', 'Cloud services'],
  ],
  // The afternoon, between Klass Online and MeritHyre.
  day: [
    [0, 780],
    [1, 840],
  ],
  preface: {
    file: 'learned/cloud.md',
    kicker: 'SOMETHING NEW I LEARNED · CLOUD',
    title: 'Cloud engineering',
    about:
      'The cloud behind the products I lead: environments, edge and custom domains on Azure, and services rolled out on Google Cloud Run.',
    footer: 'Running in the cloud',
  },
});
