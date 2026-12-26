// Course destinations and signals are shared with the review engine.
export const tracks={
 identity:{title:'核实谁有权联系你',lesson:'job-channel',signal:/联系|授权|身份|目录|来源|转发|原帖|群里|岗位编号|公开(?:邮箱|电话|渠道)|官网|回拨|名单|对接人/},
 process:{title:'把办理条件逐项对照',lesson:'job-app',signal:/签到|空项|分开处理|暂停任务|整份任务|资料任务|原始记录|安装|共享|流程|邮件|邮箱|排班|确认单|结算|工时|条件/},
 fee:{title:'判断预付费用的依据',lesson:'job-fee',signal:/发票|收据|票据|抵扣|预付|费|押金|退款|交钱|先付|工资|报酬|垫付/},
 receipt:{title:'从本人订单核实收款',lesson:'trade-platform',signal:/流水|同额|那笔|这笔|另一单|进账|截图|收款|支付|到账|付款|订单|交书/},
 handover:{title:'把收款与交接分开确认',lesson:'trade-record',signal:/见面|来拿|交书|取书|代领|本人|交接|验书|书况|笔记|缺页/},
 refund:{title:'区分取消、退款和到账',lesson:'trade-record',signal:/取消|退款|退钱|退回|原路|平台|到账|入账|售后|客服/},
 channel:{title:'避免另开退款渠道',lesson:'service-share',signal:/流水|同额|那笔|这笔|另一单|支出|私下|转账|扫码|收款码|二维码|退两次|再退|客服|平台/},
} as const;
export type Track=keyof typeof tracks;
