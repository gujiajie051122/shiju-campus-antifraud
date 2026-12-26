import type {Metadata} from "next";
import {JobWorkshop} from '../components/JobWorkshop';

export const metadata: Metadata={
 title:"求职兼职情境演练 | 识局",
 description:"模拟校园群聊兼职邀约与面试入职沟通，通过自由对话、独立材料核查与 AI 复盘训练反诈判断力。",
};

export default function Page(){return <JobWorkshop/>;}
