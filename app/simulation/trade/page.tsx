import type {Metadata} from "next";
import {TradeWorkshop} from '../../components/TradeWorkshop';

export const metadata: Metadata={
 title:"校园二手交易情境演练 | 识局",
 description:"模拟校园二手交书与售后退款场景，对照付款截图、卖家订单与平台售后状态练习独立核实。",
};

export default function Page(){
 return <TradeWorkshop/>;
}
