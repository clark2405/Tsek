import { auto, blankItem, enumKeys, examMax, LET, newId } from './scoring';
import type { CognitiveLevel, Exam, ExamResult } from './types';

export function createSampleExam(): { exam: Exam; results: ExamResult[] } {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const now = Date.now();
  const ex: Exam = {
    id: newId('e'),
    title: 'Sample: Science 6 Plants Quiz',
    subject: 'Science 6',
    section: '6 - Sampaguita',
    lenient: true,
    hasQuestions: true,
    quarter: 2,
    component: 'ww',
    at: now,
    items: [],
  };

  const sampleMc: Array<[string, string, string[]]> = [
    [
      'B',
      'Which part of the plant absorbs water and minerals from the soil?',
      ['Stem', 'Roots', 'Leaves', 'Flower'],
    ],
    [
      'C',
      'Which gas do green plants take in from the air during photosynthesis?',
      ['Oxygen', 'Nitrogen', 'Carbon dioxide', 'Hydrogen'],
    ],
    [
      'A',
      'Where does most photosynthesis take place in a plant?',
      ['Leaves', 'Roots', 'Seeds', 'Bark'],
    ],
    [
      'D',
      'Which plant tissue carries water upward from the roots to the leaves?',
      ['Phloem', 'Cuticle', 'Cortex', 'Xylem'],
    ],
    [
      'B',
      'What is the main source of energy for photosynthesis?',
      ['Wind', 'Sunlight', 'Moonlight', 'Soil'],
    ],
    [
      'A',
      'Which part of the flower produces pollen grains?',
      ['Anther', 'Sepal', 'Ovary', 'Petiole'],
    ],
    [
      'C',
      'What do plants release into the air as a by-product of making food?',
      ['Carbon monoxide', 'Methane', 'Oxygen', 'Argon'],
    ],
    [
      'D',
      'Which structure protects a flower bud before it opens?',
      ['Pistil', 'Stamen', 'Petal', 'Sepal'],
    ],
    [
      'B',
      'What process moves water vapor out through leaf openings?',
      ['Germination', 'Transpiration', 'Pollination', 'Respiration'],
    ],
    [
      'A',
      'Which sugar is produced by plants during photosynthesis?',
      ['Glucose', 'Calcium', 'Iron', 'Salt'],
    ],
  ];

  sampleMc.forEach(([key, q, choices]) =>
    ex.items.push({ ...blankItem('mc'), key, q, choices })
  );

  const sampleTf: Array<[string, string]> = [
    ['T', 'Green plants make their own food using sunlight, water, and carbon dioxide.'],
    ['F', 'Roots carry out most of the photosynthesis in a tree.'],
    ['T', 'Flowers are the reproductive organs of flowering plants.'],
    ['T', 'Seeds need water and warmth to begin germinating.'],
    ['F', 'Plants do not need water once their leaves have grown.'],
  ];
  sampleTf.forEach(([key, q]) => ex.items.push({ ...blankItem('tf'), key, q }));

  const sampleId: Array<[string, string]> = [
    ['photosynthesis', 'Process by which green plants convert light energy into food.'],
    ['chlorophyll', 'Green pigment in chloroplasts that traps light energy.'],
    ['stomata|stoma', 'Tiny openings on the underside of leaves where gases enter and exit.'],
  ];
  sampleId.forEach(([key, q]) => ex.items.push({ ...blankItem('id'), key, q }));

  ex.items.push({
    ...blankItem('enum'),
    key: 'petal\nsepal\nstamen\npistil',
    need: 3,
    q: 'List any three main parts of a complete flower.',
  });
  ex.items.push({
    ...blankItem('essay'),
    pts: 5,
    q: 'Why are green plants important to animals?',
    rubric: '2 pts: plants make food/oxygen; 2 pts: a clear example; 1 pt: clear writing',
  });

  // Made-up competencies and levels, so the DepEd reports have something to show.
  const FOOD = 'Describe how plants make food';
  const PARTS = 'Describe the parts of a plant and what they do';
  const FLOWER = 'Describe the parts of a flower and how plants reproduce';
  const tags: Array<[string, CognitiveLevel]> = [
    [PARTS, 'remember'],
    [FOOD, 'remember'],
    [FOOD, 'remember'],
    [PARTS, 'understand'],
    [FOOD, 'understand'],
    [FLOWER, 'remember'],
    [FOOD, 'understand'],
    [FLOWER, 'understand'],
    [PARTS, 'understand'],
    [FOOD, 'remember'],
    [FOOD, 'understand'],
    [PARTS, 'understand'],
    [FLOWER, 'remember'],
    [FLOWER, 'apply'],
    [PARTS, 'apply'],
    [FOOD, 'remember'],
    [FOOD, 'remember'],
    [PARTS, 'remember'],
    [FLOWER, 'remember'],
    [FOOD, 'evaluate'],
  ];
  ex.items = ex.items.map((it, i) =>
    tags[i] ? { ...it, competency: tags[i]![0], level: tags[i]![1] } : it
  );

  const names = [
    'Andrea Santos',
    'Miguel Reyes',
    'Bea Villanueva',
    'Carlo Mendoza',
    'Jasmine Cruz',
    'Paolo Garcia',
    'Trisha Bautista',
    'Kyle Ramos',
    'Nicole Aquino',
    'Joshua Dela Cruz',
    'Angel Fernandez',
    'Mark Navarro',
    'Sofia Castillo',
    'Ivan Torres',
  ];
  const hard = [
    0.9, 0.8, 0.55, 0.85, 0.4, 0.9, 0.75, 0.3, 0.8, 0.65, 0.9, 0.6, 0.85, 0.7, 0.5, 0.8, 0.6, 0.45,
    0.6, 0.5,
  ];
  const max = examMax(ex);

  // A few close spellings, for the teacher to count or accept.
  const typos: Record<string, string> = {
    photosynthesis: 'photosintesis',
    chlorophyll: 'chlorophyl',
    stomata: 'stomatta',
  };

  const results: ExamResult[] = names.map((nm, k) => {
    const ab = 0.35 + rnd() * 0.6;
    const rows = ex.items.map((it, i) => {
      // Stronger students get more right on every item, as in a real class, so
      // the sample's item analysis (and key checks) look like a real one.
      const ok = rnd() < Math.min(0.97, Math.max(0.03, hard[i] * 0.9 + (ab - 0.65) * 1.6));
      let ans = '';
      let ai: number | null = null;
      if (it.type === 'mc') {
        ans = ok ? it.key : LET[(LET.indexOf(it.key) + 1 + Math.floor(rnd() * 3)) % 4];
      } else if (it.type === 'tf') {
        ans = ok ? it.key : it.key === 'T' ? 'F' : 'T';
      } else if (it.type === 'id') {
        ans = ok ? it.key.split('|')[0] : ['', 'leaf', 'roots', 'sunlight'][Math.floor(rnd() * 4)];
        if (ok && k % 5 === 1) ans = typos[ans] ?? ans;
      } else if (it.type === 'enum') {
        ans = enumKeys(it)
          .slice(0, ok ? 3 : 1 + Math.floor(rnd() * 2))
          .join(', ');
      } else {
        ai = Math.round(ab * 5);
        ans = 'Plants give oxygen and food to animals.';
      }
      const r = { ans, ai, reason: ai != null ? 'Sample score' : '', over: false };
      const s = auto(it, ans, true, r);
      return { ...r, earned: s.earned, flag: s.flag };
    });

    return {
      id: newId('r'),
      examId: ex.id,
      name: nm,
      section: ex.section,
      at: now,
      rows,
      total: rows.reduce((sum, r) => sum + r.earned, 0),
      max,
    };
  });

  return { exam: ex, results };
}
