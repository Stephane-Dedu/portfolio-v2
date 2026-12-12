import type { Lang } from '../i18n/ui';

type Localized = Record<Lang, string>;
export type CertIconName = 'aws' | 'terraform' | 'kubernetes';
/** Symbol the home sculpture draws for a step of the path */
export type Emblem = 'gauge' | 'agents' | 'loop' | 'code';
/** start (YYYY-MM) orders the steps of the path sculpture; no end = ongoing */
type Span = { id: string; start: string; end?: string; emblem: Emblem };

export const site = {
  name: 'Stéphane Dedu',
  domain: 'sdedu.cloud',
  role: 'SRE / Cloud Engineer',
  learning: {
    en: 'learning AI infra & inference engineering',
    fr: 'j’apprends l’infra IA & l’inference engineering',
  } as Localized,
  pitch: {
    en: 'Currently SRE at Welcome to the Jungle. I came to infra from the application side, building AI agents and shipping microservices to Kubernetes, and now work on reliability, platform tooling and Kubernetes security.',
    fr: 'Actuellement SRE chez Welcome to the Jungle. Je suis arrivé à l’infra par le côté applicatif, en construisant des agents IA et en déployant des microservices sur Kubernetes, et je travaille maintenant sur la fiabilité, l’outillage plateforme et la sécurité Kubernetes.',
  } as Localized,
  pitchEmphasis: {
    en: 'reliability, platform tooling and Kubernetes security',
    fr: 'la fiabilité, l’outillage plateforme et la sécurité Kubernetes',
  } as Localized,
  github: 'https://github.com/Stephane-Dedu',
  linkedin: 'https://www.linkedin.com/in/st%C3%A9phane-dedu-14579a266/',
  /** Published from the CV editor (cv.sdedu.cloud): the version picked there for each language. */
  cv: {
    en: 'https://cv.sdedu.cloud/public/en.pdf',
    fr: 'https://cv.sdedu.cloud/public/fr.pdf',
  } as Localized,
  experience: [
    {
      role: { en: 'SRE (apprentice)', fr: 'SRE (alternance)' },
      company: 'Welcome to the Jungle',
      period: { en: 'Sep 2026 - present', fr: 'sept. 2026 - aujourd’hui' },
      current: true,
      id: 'wttj',
      start: '2026-09',
      emblem: 'gauge',
      details: {
        en: 'Platform team: Kubernetes on AWS, infrastructure as code, supply chain security and FinOps. Prepared the Dependency-Track v5 migration with zero impact on production (parallel environment on EKS with Helm, PostgreSQL on RDS, private access through Cloudflare Zero Trust), rehearsing the database cutover on a restored RDS snapshot to size the downtime. Building FinOps from scratch: cost per product, team and environment down to the pod (EKS split cost allocation), tagging enforced in Terraform/Terragrunt at plan time, CUR 2.0 to Athena reporting with budget and anomaly alerts in Slack.',
        fr: 'Équipe Platform : Kubernetes sur AWS, infrastructure as code, sécurité de la supply chain logicielle et FinOps. Préparation de la migration Dependency-Track v5 sans impact sur la production (environnement parallèle sur EKS avec Helm, PostgreSQL sur RDS, accès privé via Cloudflare Zero Trust), avec une répétition de la migration de la base sur un snapshot RDS restauré pour dimensionner le downtime. Mise en place du FinOps from scratch : coût par produit, équipe et environnement jusqu’au pod (EKS split cost allocation), tagging imposé dans Terraform/Terragrunt dès le plan, reporting CUR 2.0 vers Athena avec alertes budget et anomalies dans Slack.',
      },
    },
    {
      role: { en: 'Backend & Agentic developer (apprentice)', fr: 'Développeur Backend & Agentic (alternance)' },
      company: 'Swapn',
      period: { en: 'Oct 2025 - Sep 2026', fr: 'oct. 2025 - sept. 2026' },
      id: 'swapn',
      start: '2025-10',
      end: '2026-09',
      emblem: 'agents',
      details: {
        en: 'Async FastAPI microservices, PostgreSQL/pgvector, Redis, Celery and LLM agents on AWS Bedrock, deployed to Kubernetes with Helm, CI/CD and Prometheus monitoring. Bedrock costs cut by 40% (prompt caching, ElastiCache).',
        fr: 'Microservices FastAPI async, PostgreSQL/pgvector, Redis, Celery et agents LLM sur AWS Bedrock, déployés sur Kubernetes avec Helm, CI/CD et monitoring Prometheus. Coûts Bedrock réduits de 40 % (prompt caching, ElastiCache).',
      },
    },
  ] as ({ role: Localized; company: string; period: Localized; details?: Localized; current?: boolean } & Span)[],
  education: [
    {
      degree: { en: 'Master’s in DevOps, Cloud & Infrastructure', fr: 'Mastère DevOps, Cloud & Infrastructure' },
      school: 'Sup de Vinci',
      period: '2026 - 2028',
      id: 'master',
      start: '2026-09',
      end: '2028-09',
      emblem: 'loop',
      details: {
        en: 'Cloud providers, infrastructure as code, Kubernetes, monitoring (Grafana, Prometheus).',
        fr: 'Cloud providers, infrastructure as code, Kubernetes, monitoring (Grafana, Prometheus).',
      },
    },
    {
      degree: { en: 'Bachelor’s in Software Engineering', fr: 'Bachelor Développement Informatique' },
      school: 'Sup de Vinci',
      period: '2026',
      id: 'bachelor',
      start: '2026-01',
      end: '2026-12',
      emblem: 'code',
      details: {
        en: 'Back-end architecture, Python, Git, CI/CD, Docker, React.',
        fr: 'Architecture back-end, Python, Git, CI/CD, Docker, React.',
      },
    },
  ] as ({ degree: Localized; school: string; period: string; details?: Localized } & Span)[],
  // Newest first. verify: public Credly page
  certs: [
    {
      code: 'CKS',
      name: 'Certified Kubernetes Security Specialist',
      issuer: 'CNCF',
      issued: { en: 'Jul 2026', fr: 'juil. 2026' },
      icon: 'kubernetes',
      verify: 'https://www.credly.com/badges/ed54f617-6eb1-499a-8fcc-968e5a9b1686',
    },
    {
      code: 'CKA',
      name: 'Certified Kubernetes Administrator',
      issuer: 'Linux Foundation',
      issued: { en: 'Mar 2026', fr: 'mars 2026' },
      icon: 'kubernetes',
      verify: 'https://www.credly.com/badges/38edcc44-ba5c-4762-8b19-335f286b3a96',
    },
    {
      code: 'SAA',
      name: 'AWS Solutions Architect – Associate',
      issuer: 'AWS',
      issued: { en: 'Jan 2026', fr: 'janv. 2026' },
      icon: 'aws',
      verify: 'https://www.credly.com/badges/393932de-9587-40b5-96c7-9cdc582aebe1',
    },
    {
      code: 'TFA',
      name: 'HashiCorp Terraform Associate (004)',
      issuer: 'HashiCorp',
      issued: { en: 'Jan 2026', fr: 'janv. 2026' },
      icon: 'terraform',
      verify: 'https://www.credly.com/badges/99d7c8f1-d7e1-4326-abe1-4d5f0916b8a5',
    },
  ] as { code: string; name: string; issuer: string; issued: Localized; icon: CertIconName; verify: string }[],
};

