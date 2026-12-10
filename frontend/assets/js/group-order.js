function groupEscape(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

const supportBotScript = document.createElement("script");
supportBotScript.src = "/assets/js/support-bot.js";
document.body.append(supportBotScript);

const inviteCode = new URLSearchParams(location.search).get("code");
const groupHost = document.querySelector("#groupOrderDetails");
const groupMessage = document.querySelector("#groupOrderMessage");
let groupDetails;

async function loadGroupOrder() {
  if (!inviteCode) throw new Error("This invitation link is missing its group code.");
  const response = await fetch(`/api/group-orders/${encodeURIComponent(inviteCode)}`, { credentials: "include" });
  const result = await response.json();
  if (response.status === 401) {
    sessionStorage.setItem("dinein-group-return", location.pathname + location.search);
    return location.assign("/pages/login.html");
  }
  if (!response.ok) throw new Error(result.message || "Unable to load this group order.");
  groupDetails = result.data;
  const items = groupDetails.items.map(item => `<li>${groupEscape(item.name)} × ${item.quantity}</li>`).join("");
  groupHost.innerHTML = `<section class="panel p-4"><h2 class="h4">${groupEscape(groupDetails.hotel)}</h2><ul>${items}</ul><p class="mb-1">Order total: <strong>Rs. ${Number(groupDetails.totalAmount).toLocaleString()}</strong></p><p class="mb-3">Your equal share: <strong>Rs. ${groupDetails.shareAmount == null ? "—" : Number(groupDetails.shareAmount).toLocaleString()}</strong></p><div class="progress mb-2" role="progressbar" aria-label="Group members joined" aria-valuenow="${groupDetails.membersJoined}" aria-valuemin="0" aria-valuemax="${groupDetails.requiredMembers}"><div class="progress-bar" style="width:${Math.round(groupDetails.membersJoined / groupDetails.requiredMembers * 100)}%"></div></div><p class="small text-secondary">${groupDetails.membersJoined}/${groupDetails.requiredMembers} joined · ${groupDetails.membersPaid}/${groupDetails.requiredMembers} paid</p><div id="groupAction"></div></section>`;
  const action = document.querySelector("#groupAction");
  if (groupDetails.isMember && !groupDetails.mySharePaid && groupDetails.status === "PAYMENT_PENDING") {
    action.innerHTML = `<button id="joinGroup" class="btn btn-royal w-100">Pay my equal share</button>`;
    document.querySelector("#joinGroup").addEventListener("click", () => {
      sessionStorage.setItem("dinein-order-id", groupDetails.orderId);
      location.assign("/pages/payment.html");
    });
  } else if (groupDetails.mySharePaid) {
    action.innerHTML = "<div class='alert alert-success mb-0'>Your share is paid. The group order confirms once everyone has joined and paid.</div>";
  } else if (groupDetails.canJoin) {
    action.innerHTML = "<button id='joinGroup' class='btn btn-royal w-100'>Join group order</button>";
    document.querySelector("#joinGroup").addEventListener("click", async () => {
      const joinResponse = await fetch(`/api/group-orders/${encodeURIComponent(inviteCode)}/join`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: "{}"
      });
      const joined = await joinResponse.json();
      if (!joinResponse.ok) {
        groupMessage.textContent = joined.message;
        groupMessage.className = "alert alert-danger";
        return;
      }
      await loadGroupOrder();
    });
  } else {
    action.innerHTML = `<div class="alert alert-secondary mb-0">This group is ${groupDetails.status === "CONFIRMED" ? "confirmed" : "full or closed"}.</div>`;
  }
}

loadGroupOrder().catch(error => {
  groupMessage.textContent = error.message;
  groupMessage.className = "alert alert-danger";
});
