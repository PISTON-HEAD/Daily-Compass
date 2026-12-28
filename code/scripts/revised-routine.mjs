// Preserve existing task IDs and notes when applying the requested timetable.
export function revisedRoutine(existing) {
  const config = structuredClone(existing);
  const all = config.sections.flatMap(s => s.tasks);
  const daily = [1, 2, 3, 4, 5, 6, 7];
  const task = (id, title, start, minutes, note) => ({ ...(all.find(t => t.id === id) || { id, note }), title, start, minutes, days: daily });
  const moving = new Set(['sql', 'gen-ai', 'agentic-ai', 'rag', 'react', 'light-stretch', 'morning-run', 'workout']);
  const remaining = id => (config.sections.find(s => s.id === id)?.tasks || []).filter(t => !moving.has(t.id));
  config.dayStartsAt = '08:00';
  config.sleepAt = '01:00';
  config.sections = config.sections.map(section => {
    if (section.id === 'morning') return {
      ...section, start: '08:00', remindAt: '10:15',
      description: 'Wake at 8. Stretch, run, then freshen up. Study 8:45–10:15; the final 35 minutes stay open.',
      tasks: [
        task('light-stretch', 'Light stretch', '08:00', 10, 'An easy start to the morning.'),
        task('morning-run', 'Morning run', '08:10', 20, '20 minutes, then return and get ready for study.'),
        task('gen-ai', 'Revise Java & Spring Boot', '08:45', 25, 'Review your notes and explain a few concepts.'),
        task('sql', 'Revise SQL', '09:10', 30, 'Work through a query and explain why it works.'),
        ...remaining('morning')
      ],
      openBlocks: [{ start: '09:40', minutes: 35, label: 'Open study time — choose the topic later' }]
    };
    if (section.id === 'evening') return {
      ...section, start: '17:45', remindAt: '19:20',
      description: 'Workout time, 5:45–7:20 pm at the latest. Add your workout details whenever you are ready.',
      tasks: [task('workout', 'Workout', '17:45', 95, 'Reserved until 7:20 pm at the latest. Workout details to be added later.'), ...remaining('evening')]
    };
    if (section.id === 'night') return {
      ...section, start: '22:00', remindAt: '00:30',
      description: 'Study 10 pm–12:30 am. Wind down afterward and sleep at 1 am.',
      tasks: [
        task('agentic-ai', 'Study RAG', '22:00', 60, 'One focused hour on your RAG course.'),
        task('react', 'Build with React', '23:00', 60, 'One focused hour of React practice.'),
        task('rag', 'Study system design', '00:00', 30, 'Review your system design PDF and explain one topic.'),
        ...remaining('night')
      ]
    };
    return { ...section, tasks: remaining(section.id) };
  });
  return config;
}
