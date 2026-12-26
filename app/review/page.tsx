import type {Metadata} from "next";
import Workspace from '../Workspace';
import {ReviewEntry} from '../components/ReviewEntry';

export const metadata: Metadata={
 title:"演练复盘工作台 | 识局",
 description:"基于已核查材料、关键操作轨迹与个人判断理由，生成有据可查的演练复盘分析。",
};

export default function Page(){return <ReviewEntry fallback={<Workspace initialSection="review"/>}/>;}
