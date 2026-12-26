import { jobReviewPlan, jobStories, type JobRun } from './job-workshop.ts';
import { jobOutcome } from './job-outcome.ts';
import { refundTitle, tradeOutcome, type TradeRun } from './trade-simulation.ts';

export function scenarioRecords(jobs: JobRun[], trades: TradeRun[]) {
  const jobRows = jobs.map(run => {
    const checks = jobReviewPlan(run).checks;
    const outcome = jobOutcome(run);
    return {
      scenario: 'job' as const, run, mode: run.mode === 'learning' ? 'learning' : 'independent',
      title: jobStories[run.mode].title, at: run.logs[0]?.at ?? '',
      state: outcome.state, result: outcome.title,
      evidence: checks === 2 ? '已取得两类独立材料' : checks === 1 ? '已取得一类独立材料' : '尚未取得独立材料',
      href: (run.decision ? '/review' : '/simulation') + '?run=' + encodeURIComponent(run.id),
    };
  });
  const tradeRows = trades.map(run => {
    const outcome = tradeOutcome(run);
    const refund = run.scenario === 'refund';
    const verified = ['verified', 'blocked', 'refund-verified'].includes(outcome.code);
    const risk = ['risk', 'premature', 'refund-risk', 'misread', 'refund-misread'].includes(outcome.code);
    const evidence = run.afterSaleViewed ? '已查看平台售后详情'
      : run.orderViewed ? '已核对本人订单'
      : run.screenshotViewed ? '仅查看了买家附件' : '尚未查看交易材料';
    return {
      scenario: 'trade' as const, run, mode: refund ? 'independent' : 'learning',
      title: refund ? refundTitle : '教材现在能交吗？', at: run.startedAt,
      state: verified ? 'verified' : risk ? 'risk' : run.decision ? 'pending' : 'ongoing',
      result: outcome.title, evidence,
      href: '/simulation/trade?run=' + encodeURIComponent(run.id),
    };
  });
  return [...jobRows, ...tradeRows].sort((a,b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));
}

export function completedScenarioRecords(jobs: JobRun[], trades: TradeRun[]) {
  return scenarioRecords(jobs, trades).flatMap(row => {
    if (!row.run.decision) return [];
    const completedAt = row.scenario === 'job'
      ? row.run.logs.findLast(log => log.action === 'decision')?.at
      : row.run.completedAt;
    const activityAt = row.scenario === 'job' ? row.run.logs.at(-1)?.at : row.run.messages.findLast(message => message.at)?.at;
    return [{ ...row, completedAt, reviewAt: completedAt ?? activityAt ?? row.at }];
  }).sort((a,b) => (Date.parse(b.reviewAt) || 0) - (Date.parse(a.reviewAt) || 0));
}
