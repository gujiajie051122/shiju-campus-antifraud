"use client";
import {ArrowLeft, ArrowRight, Check, ChevronDown, ClipboardList, MessageSquare, ShieldCheck} from "lucide-react";
import {BranchReplay} from './BranchReplay';
import {MaterialArchive} from './SceneCards';
import {jobStoryReview} from '@/lib/job-story';
import {jobOutcome} from "@/lib/job-outcome";
import {jobReviewBasis, jobReviewInput} from "@/lib/job-reflection";
import type {ReflectionRecord} from "@/lib/reflection-types";
import {explainJobFinding, jobActionLabels, jobBasisFeedback, jobBasisLabels, jobReview, jobReviewPlan, jobStories, nextJobChallenge, type JobMode, type JobRun} from "@/lib/job-workshop";
import {JobAIReflection} from "./JobAIReflection";
import {SiteNav} from "./SiteNav";
import {ReviewRunPicker} from "./ReviewRunPicker";
import {useJobRecords} from "./JobHistory";
import {decisionSaved} from "./records-view";

export function JobReview({run, history, original, replay, onStart, onSaveReflection}: {
  run: JobRun;
  history: JobRun[];
  original?: JobRun;
  replay: (index:number)=>boolean;
  onStart: (mode: JobMode) => void;
  onSaveReflection: (record: ReflectionRecord) => boolean;
}) {
  const {runs}=useJobRecords();
  const saved=decisionSaved(run,runs);
  const plan = jobReviewPlan(run);
  const outcome = jobOutcome(run);
  const earned = outcome.badges.filter(badge => badge.earned);
  const judgment = explainJobFinding(run);
  const basisNotes = jobBasisFeedback(run);
  const story = jobStories[run.mode];
  const guided = run.mode === "learning";
  const decision = {pause:"暂缓办理", continue:"继续办理", exit:"结束沟通", report:"标记并报告"}[run.decision ?? "pause"];
  const actions = run.logs.filter(log => log.action !== "actor" && log.action !== "user");
  const messages = run.logs.filter(log => log.action === "actor" || log.action === "user");
  const risk = run.decision === "continue" && outcome.state !== "confirmed";
  const replayPanel = <BranchReplay key={run.id} run={run} original={original} replay={replay}/>;
  const time = (value: string) => new Date(value).toLocaleTimeString("zh-CN", {hour:"2-digit", minute:"2-digit"});
  function openTranscript() {
    const transcript = document.querySelector<HTMLDetailsElement>("#job-review-chat");
    if (!transcript) return;
    transcript.open = true;
    transcript.querySelector("summary")?.focus({preventScroll:true});
    transcript.scrollIntoView({block:"center"});
  }
  return <div className="job-module job-review-page job-review-refined">
    <SiteNav active="/review"/>
    <main className="job-report">
      {saved?<ReviewRunPicker scenario="job" id={run.id}/>:<p role="alert" className="records-storage-error">未能确认本轮决定已保存。请先保留此页面并检查浏览器存储空间，离开后可能无法恢复这次复盘。</p>}
      <header className="job-report-heading">
        <div>
          <span className="job-report-context">求职兼职 <span aria-hidden="true">/</span> {guided ? "引导演练" : "独立挑战"}</span>
          <h1>本轮演练复盘</h1>
          <p>{story.title}</p>
        </div>
        <a className="job-report-back" href="/simulation"><ArrowLeft size={16} aria-hidden="true"/>返回情境模拟</a>
      </header>

      <section className={"job-result-banner job-result-" + outcome.state} aria-label="本轮结果">
        <div className="job-result-copy">
          <span className="job-result-icon"><ShieldCheck size={26} aria-hidden="true"/></span>
          <div>
            <span className="job-result-label">本轮结论</span>
            <h2>{outcome.title}</h2>
            <p>{outcome.description}</p>
          </div>
        </div>
        <dl>
          <div><dt>最终行动</dt><dd>{decision}</dd></div>
          <div><dt>风险操作</dt><dd>{outcome.install ? "曾点击模拟安装（未安装）" : risk ? "选择继续，请核对判断依据" : "未记录风险操作"}</dd></div>
        </dl>
      </section>
      <nav className="review-links" aria-label="复盘导航"><a href="#job-ai-reflection">AI 复盘</a><a href="#review-practice">针对性练习</a><a href="#branch-replay">{original?'对照两次选择':'换个选择再试'}</a></nav>
      {original&&replayPanel}

      <div className="job-report-layout">
        <section className="job-report-content" aria-label="判断复盘">
          {jobStoryReview(run).length>0&&<section className="job-report-panel" aria-label="本轮剧情回顾"><header className="job-panel-heading"><h2>你的选择如何影响后续</h2></header>{jobStoryReview(run).map(item=><article key={item.title}><h3>{item.title}</h3><p>{item.text}</p></article>)}</section>}
          <section className="job-basis-ledger job-report-panel">
            <header className="job-panel-heading"><h2>判断依据</h2></header>
            <div className="job-basis-list">
              {jobReview(run).map((item, index) => <article key={item.title}>
                <header><h3>{item.title}</h3><small>{item.state}</small></header>
                <p>{item.text}</p>
                {index === 2 && <blockquote>
                  <span>你的判断理由</span>
                  <p>{run.rationale || "本轮未填写判断理由。"}</p>
                </blockquote>}
              </article>)}
            </div>
            <section className="job-judgment-summary" aria-labelledby="job-judgment-feedback">
              <h3 id="job-judgment-feedback">{judgment.title}</h3>
              <p><strong>提交的判断</strong> · {judgment.submitted}</p>
              {judgment.points.length > 0
                ? <ul>{judgment.points.map(point => <li key={point}>{point}</li>)}</ul>
                : <p>本轮取得的独立核实材料有限，可以从下列待核实事项入手。</p>}
            </section>
            {run.basis&&<section className="job-judgment-summary job-cited-evidence" aria-label="你引用的材料">
              <h3>你引用的材料</h3>
              {run.basis.length ? run.basis.map(key=><details key={key}>
                <summary>{jobBasisLabels[key]}</summary>
                <p>{run.logs.findLast(log=>log.action===key)?.text}</p>
              </details>) : <p>目前依据不足</p>}
              {basisNotes.length>0&&<ul>{basisNotes.map(note=><li key={note}>{note}</li>)}</ul>}
            </section>}
          </section>

          <section className="job-report-panel job-action-notes" aria-label="行动反馈与后续核实">
            <section className="job-next-check">
              <h2>下一步核实</h2>
              {plan.gaps.length > 0
                ? <ul>{plan.gaps.map(gap => <li key={gap}>{gap}</li>)}</ul>
                : <p>已取得岗位目录与联系人授权材料。下一次可进一步说明两类来源如何支持你的决定。</p>}
            </section>
            <section className="job-earned-section" aria-label="本轮成就">
              <h2>本轮行动反馈</h2>
              {earned.length > 0
                ? <div className="job-earned-chips">{earned.map(badge => <span key={badge.id} title={badge.reason}><Check size={15} aria-hidden="true"/>{badge.title}</span>)}</div>
                : <p>本轮尚未形成可授予成就的行动依据。</p>}
              <details className="job-other-paths">
                <summary>查看{earned.length ? "成就依据与其他行动路径" : "行动路径"}<ChevronDown size={16} aria-hidden="true"/></summary>
                <div>{outcome.badges.map(badge => <p key={badge.id}><strong>{badge.title} <small>{badge.earned ? "已达成" : "待探索"}</small></strong>{badge.reason}</p>)}</div>
              </details>
              <small>成就对应不同的应对方式，无需尝试风险操作。</small>
            </section>
          </section>

          <JobAIReflection history={history} key={run.id + jobReviewBasis(jobReviewInput(run))} run={run} onSave={onSaveReflection} canPersist={saved}/>

          <div className="job-report-panel job-report-details">
            <details className="job-review-more">
              <summary>理解情境中的影响因素<ChevronDown size={17} aria-hidden="true"/></summary>
              <section className="job-psych">
                {plan.factors.map(factor => <div key={factor.title}><h3>{factor.title}</h3><p>{factor.text}</p></div>)}
                <small>这些是情境诱因与行动提示，不是个人心理诊断。</small>
              </section>
            </details>
            <details className="job-review-more">
              <summary>针对本轮问题继续学习<ChevronDown size={17} aria-hidden="true"/></summary>
              <div className="job-compact-practice">{plan.practice.map(item => <article key={item.lesson}>
                <h3>{item.title}</h3><p>{item.why}</p>
                <a href={"/learn?lesson=" + item.lesson}>阅读课程 ↗</a>
                <a href={"/learn?tab=quiz&scope=" + item.lesson}>专项练习 ↗</a>
              </article>)}</div>
            </details>
            <MaterialArchive run={run}/>
            <details className="job-transcript" id="job-review-chat">
              <summary><MessageSquare size={16} aria-hidden="true"/>回看本轮对话 · {messages.length} 条消息<ChevronDown size={17} aria-hidden="true"/></summary>
              <ol>{messages.map(log => <li key={log.id}>
                <header><strong>{log.action === "user" ? "我" : story.name}</strong><time dateTime={log.at}>{time(log.at)}</time></header>
                {log.quote && <blockquote>{log.quote.name}：{log.quote.text}</blockquote>}
                <p>{log.text}</p>
              </li>)}</ol>
            </details>
          </div>
        </section>

        <aside className="job-report-panel job-report-aside" aria-label="本轮行动记录">
          <header className="job-panel-heading"><ClipboardList size={19} aria-hidden="true"/><h2>本轮行动记录</h2></header>
          <div className="job-report-aside-content">
            <ol className="job-review-timeline">{actions.map(log => <li key={log.id}>
              <time dateTime={log.at}>{time(log.at)}</time><strong>{log.action === "decision" ? decision : jobActionLabels[log.action]}</strong>
              {log.action !== "hint" && log.action !== "decision" && <details><summary>查看当时的材料</summary><p>{log.text}</p></details>}
            </li>)}</ol>
            <section className="job-sidebar-gaps">
              <h3>待核实事项</h3>
              {plan.missingLabels.length > 0
                ? <ul>{plan.missingLabels.map(item => <li key={item}>{item}</li>)}</ul>
                : <p>已取得本轮两类独立核实材料。</p>}
            </section>
            <section className="job-sidebar-note">
              <h3>记录说明</h3>
              <p>本轮结论依据已记录的操作与提交判断，不代表全面防骗能力。AI 复盘需主动生成。</p>
            </section>
          </div>
        </aside>
      </div>

      {!original&&replayPanel}
      <footer className="job-report-bottom">
        <span>{saved?"本轮记录已保存在当前浏览器":"尚未确认本轮记录已保存"}</span>
        <button type="button" onClick={openTranscript}>回看对话</button>
        <button type="button" className="job-solid-button" onClick={() => onStart(nextJobChallenge(history))}>
          {guided ? "开始独立挑战" : "再做一轮独立挑战"}<ArrowRight size={16} aria-hidden="true"/>
        </button>
      </footer>
    </main>
  </div>;
}
