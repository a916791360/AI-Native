import { loadValidatedProjectContent } from './lib/project';

const project = await loadValidatedProjectContent();

console.log(
  `Content valid: ${project.domains.length} domains, ${project.chain.length} chain stations, ${project.terms.length} terms, ${project.relations.length} relations.`,
);
