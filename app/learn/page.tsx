import type {Metadata} from "next";
import {LearningCenter} from "../components/LearningCenter";

export const metadata: Metadata={
 title:"学习中心 · 微课、题库与知识问答 | 识局",
 description:"30 节原创校园反诈图文微课、39 项精选视频、960 道情境练习题与有出处的智能知识问答。",
};

export default function LearnPage(){return <LearningCenter/>;}
