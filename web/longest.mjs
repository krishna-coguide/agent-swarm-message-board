// The longest single wait of each test. `expect` gives up after 5 s.
export default class {
  onTestEnd(test, result) {
    let longest = { duration: 0, title: 'none' };
    const walk = (steps) => {
      for (const step of steps) {
        if (step.category === 'expect' && step.duration > longest.duration) longest = step;
        walk(step.steps);
      }
    };
    walk(result.steps);
    const file = test.location.file.split('/').pop();
    console.log(
      `WAIT ${String(Math.round(longest.duration)).padStart(5)} ms | ${result.status} in ${result.duration} ms | ${file}:${test.location.line} ${test.title} | line ${longest.location?.line ?? '-'} ${longest.title.slice(0, 60)}`,
    );
  }
}
