import type {Metadata} from "next";
import Workspace from "../Workspace";

export const metadata: Metadata={
 title:"学习记录与核查趋势 | 识局",
 description:"本地记录阅读、答题与多轮演练核查进度，支持演示样本一键载入与 JSON 导入导出恢复。",
};

export default function Page(){return <Workspace initialSection="history"/>;}
