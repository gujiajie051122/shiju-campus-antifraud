import type {Metadata} from "next";
import {CaseHome} from "./components/CaseHome";

export const metadata: Metadata={
 title:"首页 · 校园反诈公开案例 | 识局",
 description:"8 篇真实校园反诈公开报道案例解读与视频入口，帮助大学生识别常见骗局信号。",
};

export default function Home(){return <CaseHome/>;}
