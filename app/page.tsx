import type {Metadata} from "next";
import {CaseHome} from "./components/CaseHome";

export const metadata: Metadata={
 title:"首页 · 校园反诈公开案例 | 识局",
 description:"从大学生亲历的案例、警方提醒和调查报道中学习识别常见骗局，查看原报道或进入校园情境演练。",
};

export default function Home(){return <CaseHome/>;}
