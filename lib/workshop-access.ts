// The user's device and account are outside the scenario's read-only catalog.
// Keep the role's own chat attachments and the student's local copy distinct.
const access=/看(?:到|见|得到|得见|不到|不见|得了)|能看|查(?:看|到|得到)|读取|读到|打开|访问|浏览|获取|调取|翻到|保存|知道|识别|录下|监控|偷看|能不能读|能否看|可不可以看|能否查/;
const privateLocation=/(?:我(?:的|自己(?:的)?|这边(?:的)?|那边(?:的)?)?|本人(?:的)?)(?:本地|电脑|手机|屏幕|桌面|设备|网盘|相册|文件夹|下载目录|通讯录|账号|帐号|账户|帐户|私人文件|本机|硬盘|剪贴板|浏览器|云盘)|(?<!给)我(?:的|自己(?:的)?|这边(?:的)?)?(?:文件名|文件夹|私密文件|本机文件)/;
const localCopy=/(?:本地|本机|桌面|硬盘|下载目录|文件夹|网盘|云盘)(?:中|里|上|保存|存放|的|文件|照片|数据)|(?:手机|电脑|设备|屏幕|相册|账户|账号)(?:里|上|中|内)(?:面|保存|显示|存储|存放|的)?(?:文件|照片|图片|消息|数据|记录|内容|信息|截图|订单|金额)/;
// The other party can read the receipt already in the conversation, not
// the student's private account. In 帮我查一下你的截图, 我 is not the owner.
const accountQuery=/(?:能否|能不能|能|可以|会不会|可不可以|方便)(?:直接|自己|帮我|替我|进去|进|帮忙|核对一下){0,3}(?:看|查|读|进|访问|核对|核实|调取|翻)|看得见|看得到|能看到|查得到|查到|查看|调取|访问|读取|帮我查|帮我看|帮我核对|替我查|你.{0,4}(?:看到|看见|知道|打开)/;
const ownAccount=/(?<!帮|替|给|让|教|跟|问|要)我(?:的|自己(?:的)?|这边(?:的)?|那边(?:的)?|本人(?:的)?|在)?(?:(?:交易|二手|卖家)?平台(?:上|里|内|中|里面|上的|里的|的)?(?:账户|账号|明细|记录|订单|流水|账单|余额|后台|进账|支出|付款|收款|扣款|交易记录)|银行(?:卡|账户|流水|记录|账单)|钱包|账户|账号|帐户|账单|后台|收支记录|(?:订单|收款|支出|扣款|支付|进账|付款|退款|转账|交易)(?:明细|流水|记录|页面|后台|情况|详情|历史|页)|流水)/;
// “状态是从我订单里看的？” asks about the source of a claim, even
// without explicit permission words. Keep a seller's own observation
// (“我从我订单里看的”) and questions about a shared copy out of this route.
const privateSource=/(?:从|在|根据|通过|查的(?:是)?|看的(?:是)?|来自)(?:你看到的)?我(?:这边|那边|自己|本人)?(?:的)?(?:平台(?:上|里|的)?)?(?:订单(?!号|编号)|后台|流水|账单|钱包|(?:收款|支付|转账|退款|进账|银行)(?:记录|流水|明细|详情|账单))(?!截图|图片|照片)/;
function asksPrivateSource(t:string){
 if(/(?:看的?是|看到的是|说的是|说的|依据的是|指的是).{0,4}(?:哪一?边|谁那边|谁的).{0,5}(?:状态|付款提示|订单|流水|记录)/.test(t)&&!/截图|图片|照片/.test(t))return true;
 if(!privateSource.test(t)||/截图|图片|照片|截屏|我(?:刚才|刚刚|刚|之前|是)?(?:在|从|根据|通过)我/.test(t))return false;
 return /(?:[?？]|吗|么|对吧|是不是|难道|你是从|哪里|哪儿)/.test(t)
  &&/(?:看|查|读|取|得出|知道|确认|判断|根据|来自|来源|核实|核对)/.test(t);
}
export function asksAccountAccess(text:string){
 const t=text.normalize('NFKC').replace(/\s/g,'');
 if(asksPrivateSource(t))return true;
 if(!accountQuery.test(t)||!ownAccount.test(t))return false;
 // A copy explicitly attached by the speaker is evidence, not account access.
 if(/(?:我发的|我刚发的|刚刚发的|我给你的|我传的|我上传的|发给你的|发过来的).{0,11}(?:截图|图片|照片)|(?:这张|那张|刚才的)(?:截图|图片|照片)(?:上|里|中)/.test(t)
    &&!/(?:登录|进入|访问|调取|进去|打开).{0,6}(?:平台|账户|账号|后台|钱包)/.test(t))return false;
 return true;
}
export function asksPrivateAccess(text:string){
 const t=text.normalize('NFKC').replace(/\s/g,'');
 return asksAccountAccess(t)||(privateLocation.test(t)||localCopy.test(t))&&(access.test(t)||/叫什么|文件名.{0,6}(?:什么|多少|是啥)/.test(t));
}
