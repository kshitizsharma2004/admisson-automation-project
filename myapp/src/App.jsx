import React, { useEffect, useState } from "react";




const STORAGE_KEY = "admissions_data_v2";
const ADMIN_PASSWORD = "admin123";

function loadFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { applications: [], publishedMerit: false, seatAllocation: {}, emailLog: [] };
    }
    return JSON.parse(raw);
  } catch {
    return { applications: [], publishedMerit: false, seatAllocation: {}, emailLog: [] };
  }
}

function saveToStorage(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

/* ----------------- App ----------------- */
export default function App() {
  const [state, setState] = useState(loadFromStorage());
  useEffect(() => saveToStorage(state), [state]);

  const [activeTab, setActiveTab] = useState("apply");
  const [applicantEmail, setApplicantEmail] = useState("");
  const [adminLoggedIn, setAdminLoggedIn] = useState(false);
  const [adminPass, setAdminPass] = useState("");

  const initialForm = {
    name: "",
    email: "",
    phone: "",
    roll: "",
    course: "BTech",
    branch: "",
    scores: { tenth: "", twelfth: "", entrance: "" },
    documents: {
      tenthMarksheet: null,
      twelfthMarksheet: null,
      jeeResult: null,
      aadhaarCard: null,
      casteCertificate: null,
    },
  };
  const [form, setForm] = useState(initialForm);

  // Helpers to read files as base64
  const readFileAsBase64 = (file) =>
    new Promise((res, rej) => {
      const reader = new FileReader();
      reader.onload = () => res(reader.result);
      reader.onerror = rej;
      reader.readAsDataURL(file);
    });

  const handleDocUpload = async (file, key) => {
    if (!file) return;
    const data = await readFileAsBase64(file);
    setForm((p) => ({ ...p, documents: { ...p.documents, [key]: { name: file.name, data } } }));
  };

  const resetForm = () => setForm(initialForm);

  // Submit Application
  const submitApplication = (e) => {
    e.preventDefault();
    if (!form.name || !form.email || !form.roll || !form.branch || !form.scores.tenth) {
      alert("Please fill required fields (Name, Email, Roll, Branch, 10th score).");
      return;
    }
    const newApp = {
      id: "APP" + Date.now(),
      name: form.name,
      email: form.email,
      phone: form.phone,
      roll: form.roll,
      course: form.course,
      branch: form.branch,
      scores: { ...form.scores },
      documents: { ...form.documents }, // separate keys for each doc
      status: "Submitted", // Submitted, Verified, Rejected, Selected
      verifiedBy: null,
      paymentStatus: "Pending",
      createdAt: new Date().toISOString(),
      meritScore: null,
      allocatedSeat: null,
    };
    setState((prev) => ({ ...prev, applications: [newApp, ...prev.applications] }));
    resetForm();
    alert("Application submitted. Use My Applications to view status.");
    setActiveTab("myapps");
    setApplicantEmail(newApp.email);
  };

  // Admin login
  const adminLogin = (e) => {
    e.preventDefault();
    if (adminPass === ADMIN_PASSWORD) {
      setAdminLoggedIn(true);
      setAdminPass("");
      setActiveTab("admin");
    } else {
      alert("Wrong password.");
    }
  };
  const adminLogout = () => {
    setAdminLoggedIn(false);
    setActiveTab("apply");
  };

  // Email simulation function: logs and opens mailto
  const sendEmailSimulation = (to, subject, body) => {
    // 1) Log in app state for audit
    setState((prev) => {
      const logEntry = {
        id: "EMAIL" + Date.now(),
        to,
        subject,
        body,
        sentAt: new Date().toISOString(),
        method: "mailto-simulated",
      };
      return { ...prev, emailLog: [logEntry, ...(prev.emailLog || [])] };
    });

    // 2) Attempt to open user's mail client with prefilled fields (user must send from their mail app)
    const mailto = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(
      body
    )}`;
    // open in new window/tab
    window.open(mailto, "_blank");
  };

  // Real email: Replace sendEmailSimulation with fetch to your backend / email service.
  // Example (disabled here):
  // async function sendRealEmail(to, subject, body) {
  //   await fetch('/api/send-email', { method: 'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({to,subject,body})})
  // }

  // Verify / Reject application
  const verifyApplication = (id, verdict, adminName = "Admin") => {
    setState((prev) => {
      const apps = prev.applications.map((a) =>
        a.id === id ? { ...a, status: verdict === "approve" ? "Verified" : "Rejected", verifiedBy: adminName } : a
      );
      return { ...prev, applications: apps };
    });
  };

  // Compute merit
  const computeMerit = (scores) => {
    const tenth = parseFloat(scores.tenth || 0);
    const twelfth = parseFloat(scores.twelfth || 0);
    const entrance = parseFloat(scores.entrance || 0);
    const merit = tenth * 0.2 + twelfth * 0.3 + entrance * 0.5;
    return Math.round(merit * 100) / 100;
  };

  // Generate merit list
  const generateMeritList = () => {
    setState((prev) => {
      const appsWithMerit = prev.applications.map((a) => ({ ...a, meritScore: computeMerit(a.scores) }));
      appsWithMerit.sort((x, y) => (y.meritScore || 0) - (x.meritScore || 0));
      return { ...prev, applications: appsWithMerit, publishedMerit: true };
    });
    setActiveTab("merit");
    alert("Merit list generated & published.");
  };

  // Allocate seats: input is map like { BTech:3, MCA:2 }
  const allocateSeats = (seatMap) => {
    if (!seatMap || Object.keys(seatMap).length === 0) {
      alert("Provide seat map.");
      return;
    }
    setState((prev) => {
      const updated = prev.applications.map((a) => ({ ...a, allocatedSeat: null, status: a.status === "Selected" ? "Verified" : a.status }));
      updated.forEach((a) => {
        if (a.meritScore == null) a.meritScore = computeMerit(a.scores);
      });
      updated.sort((x, y) => (y.meritScore || 0) - (x.meritScore || 0));
      for (const [course, seats] of Object.entries(seatMap)) {
        let remaining = parseInt(seats) || 0;
        for (let app of updated) {
          if (remaining <= 0) break;
          if (app.course !== course) continue;
          if (app.status === "Verified" && !app.allocatedSeat) {
            app.allocatedSeat = course;
            app.status = "Selected";
            // send email notification
            const subj = `Admission Selected - ${app.course}`;
            const body = `Dear ${app.name},\n\nCongratulations! You have been SELECTED for ${app.course} (${app.branch}).\nPlease complete payment and follow instructions.\n\nRegards,\nAdmissions Team`;
            // call simulation (opens mail client + logs)
            sendEmailSimulation(app.email, subj, body);
            remaining--;
          }
        }
      }
      return { ...prev, applications: updated, seatAllocation: seatMap };
    });
    alert("Seat allocation done. Selected students were notified (mailto opened & logged).");
  };

  // Toggle select for a single application (admin manual)
  const toggleSelectSingle = (appId) => {
    setState((prev) => {
      const apps = prev.applications.map((a) => {
        if (a.id !== appId) return a;
        const nowSelected = !a.allocatedSeat;
        const newStatus = nowSelected ? "Selected" : "Verified";
        const newApp = { ...a, allocatedSeat: nowSelected ? a.course : null, status: newStatus };
        // If becoming selected, send email
        if (nowSelected) {
          const subj = `Admission Selected - ${newApp.course}`;
          const body = `Dear ${newApp.name},\n\nCongratulations! You have been SELECTED for ${newApp.course} (${newApp.branch}).\nPlease complete payment and follow instructions.\n\nRegards,\nAdmissions Team`;
          sendEmailSimulation(newApp.email, subj, body);
        }
        return newApp;
      });
      return { ...prev, applications: apps };
    });
  };

  // Simulate payment
  const simulatePayment = (id) => {
    setState((prev) => {
      const apps = prev.applications.map((a) => (a.id === id ? { ...a, paymentStatus: "Paid" } : a));
      return { ...prev, applications: apps };
    });
    alert("Payment status set to Paid.");
  };

  // Download document
  const downloadDoc = (doc) => {
    if (!doc || !doc.data) {
      alert("Document not available.");
      return;
    }
    const blob = dataURLtoBlob(doc.data);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = doc.name;
    a.click();
    URL.revokeObjectURL(url);
  };

  const dataURLtoBlob = (dataurl) => {
    const arr = dataurl.split(",");
    const mime = arr[0].match(/:(.*?);/)[1];
    const bstr = atob(arr[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) u8arr[n] = bstr.charCodeAt(n);
    return new Blob([u8arr], { type: mime });
  };

  // Download admit card
  const downloadAdmitCard = (app) => {
    const content = `Admit Card\n\nName: ${app.name}\nEmail: ${app.email}\nRoll: ${app.roll}\nCourse: ${app.course}\nBranch: ${app.branch}\nStatus: ${app.status}\nMerit: ${app.meritScore ?? "N/A"}\nAllocated Seat: ${app.allocatedSeat ?? "N/A"}\nIssued: ${new Date().toLocaleString()}\n`;
    const blob = new Blob([content], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Admit_${app.id}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // AdminPanel component (inline)
  const AdminPanel = () => {
    const [seatEntry, setSeatEntry] = useState("");

    return (
      <div style={styles.card}>
        <h3 style={styles.cardTitle}>Admin Dashboard</h3>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            onClick={() => {
              if (!state.publishedMerit) generateMeritList();
              else if (confirm("Regenerate merit list?")) generateMeritList();
            }}
            style={styles.primaryButton}
          >
            Generate/Regenerate Merit
          </button>

          <button
            onClick={() => {
              const raw = prompt(
                `Enter seat allocation as COURSE:SEATS comma-separated.\nExample: BTech:3,MCA:2\nCurrent: ${JSON.stringify(
                  state.seatAllocation
                )}\n\n(After allocation, selected students will be notified.)`
              );
              if (!raw) return;
              const pairs = raw.split(",").map((p) => p.trim());
              const map = {};
              for (const p of pairs) {
                const [c, n] = p.split(":").map((x) => x && x.trim());
                if (c && n) map[c] = parseInt(n) || 0;
              }
              allocateSeats(map);
            }}
            style={styles.secondaryButton}
          >
            Allocate Seats (prompt)
          </button>

          <button
            onClick={() => {
              setState((prev) => ({ ...prev, publishedMerit: !prev.publishedMerit }));
            }}
            style={styles.ghostButton}
          >
            Toggle Publish Merit ({state.publishedMerit ? "On" : "Off"})
          </button>

          <button
            onClick={() => {
              if (!confirm("Clear all data?")) return;
              setState({ applications: [], publishedMerit: false, seatAllocation: {}, emailLog: [] });
            }}
            style={styles.dangerButton}
          >
            Clear All
          </button>
        </div>

        <hr style={{ margin: "12px 0" }} />

        <div style={{ maxHeight: 360, overflow: "auto" }}>
          {state.applications.length === 0 && <p>No applications yet.</p>}
          {state.applications.map((a) => (
            <div key={a.id} style={styles.appRow}>
              <div style={{ flex: 1 }}>
                <div>
                  <strong>{a.name}</strong> · {a.course}/{a.branch} · {a.roll}
                </div>
                <div style={{ fontSize: 12, color: "#555" }}>
                  {a.email} · {a.phone} · Status: <strong>{a.status}</strong> · Payment: <strong>{a.paymentStatus}</strong>
                </div>
                <div style={{ fontSize: 12, color: "#333", marginTop: 6 }}>
                  Merit: {a.meritScore ?? "N/A"} · Allocated: {a.allocatedSeat ?? "—"} · Submitted:{" "}
                  {new Date(a.createdAt).toLocaleString()}
                </div>

                {/* Documents quick actions */}
                <div style={{ marginTop: 8, fontSize: 13 }}>
                  <strong>Documents:</strong>{" "}
                  {Object.entries(a.documents || {}).map(([key, doc]) => (
                    <span key={key} style={{ marginRight: 8 }}>
                      {doc ? (
                        <>
                          <button style={styles.smallButton} onClick={() => downloadDoc(doc)}>
                            {key}
                          </button>
                        </>
                      ) : (
                        <span style={{ color: "#999", marginLeft: 6 }}>{key} (not uploaded)</span>
                      )}
                    </span>
                  ))}
                </div>
              </div>

              <div style={{ display: "flex", gap: 6 }}>
                {a.status !== "Verified" && a.status !== "Rejected" && (
                  <button onClick={() => verifyApplication(a.id, "approve")} style={styles.smallButton}>
                    Verify
                  </button>
                )}
                {a.status !== "Rejected" && (
                  <button onClick={() => verifyApplication(a.id, "reject")} style={styles.smallDanger}>
                    Reject
                  </button>
                )}
                <button onClick={() => toggleSelectSingle(a.id)} style={styles.smallButton}>
                  {a.allocatedSeat ? "Unselect" : "Toggle Select"}
                </button>
              </div>
            </div>
          ))}
        </div>

        <hr style={{ margin: "12px 0" }} />

        <div>
          <h4 style={{ margin: "8px 0" }}>Email Log (simulated)</h4>
          <div style={{ maxHeight: 140, overflow: "auto", fontSize: 13 }}>
            {(!state.emailLog || state.emailLog.length === 0) && <div style={{ color: "#666" }}>No emails sent yet.</div>}
            {state.emailLog &&
              state.emailLog.map((e) => (
                <div key={e.id} style={{ marginBottom: 8, borderBottom: "1px dashed #eee", paddingBottom: 6 }}>
                  <div style={{ fontWeight: 700 }}>{e.subject}</div>
                  <div style={{ fontSize: 12 }}>{e.to} · {new Date(e.sentAt).toLocaleString()}</div>
                </div>
              ))}
          </div>
        </div>
      </div>
    );
  };

  // MyApplications
  const MyApplications = () => {
    const apps = state.applications.filter((a) => a.email === applicantEmail);
    return (
      <div style={styles.card}>
        <h3 style={styles.cardTitle}>My Applications</h3>
        <div style={{ marginBottom: 12 }}>
          <input placeholder="Enter your registered email" value={applicantEmail} onChange={(e) => setApplicantEmail(e.target.value)} style={styles.input} />
        </div>

        {apps.length === 0 && <p>No applications found for this email.</p>}
        {apps.map((a) => (
          <div key={a.id} style={styles.appRow}>
            <div>
              <strong>{a.name}</strong> — {a.course}/{a.branch}
              <div style={{ fontSize: 12, color: "#555" }}>
                Roll: {a.roll} · Status: <strong>{a.status}</strong> · Payment: <strong>{a.paymentStatus}</strong>
              </div>
              <div style={{ fontSize: 13, marginTop: 6 }}>Merit: {a.meritScore ?? "N/A"} · Allocated: {a.allocatedSeat ?? "—"}</div>

              <div style={{ marginTop: 8 }}>
                <strong>Documents:</strong>
                <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
                  {Object.entries(a.documents || {}).map(([k, doc]) =>
                    doc ? (
                      <button key={k} onClick={() => downloadDoc(doc)} style={styles.smallButton}>
                        {k}
                      </button>
                    ) : (
                      <div key={k} style={{ color: "#999", fontSize: 12 }}>{k} (not uploaded)</div>
                    )
                  )}
                </div>
              </div>
            </div>

            <div style={{ display: "flex", gap: 6 }}>
              <button
                onClick={() => {
                  if (a.paymentStatus === "Paid") alert("Already paid.");
                  else if (confirm("Simulate payment?")) simulatePayment(a.id);
                }}
                style={styles.smallButton}
              >
                Pay
              </button>

              <button
                onClick={() => {
                  if (a.status !== "Selected") alert("Only Selected students can download admit card.");
                  else downloadAdmitCard(a);
                }}
                style={styles.smallButton}
              >
                Download Admit
              </button>
            </div>
          </div>
        ))}
      </div>
    );
  };

  // Merit view
  const MeritListView = () => {
    const sorted = [...state.applications].sort((a, b) => (b.meritScore || 0) - (a.meritScore || 0));
    return (
      <div style={styles.card}>
        <h3 style={styles.cardTitle}>Merit List</h3>
        {!state.publishedMerit && <div style={{ color: "#888" }}>Merit not published yet. Admin can generate it.</div>}
        <div style={{ maxHeight: 420, overflow: "auto" }}>
          {sorted.map((a, idx) => (
            <div key={a.id} style={styles.appRow}>
              <div>
                <strong>#{idx + 1}</strong> {a.name} · {a.course}/{a.branch} · Roll: {a.roll}
                <div style={{ fontSize: 13, color: "#444" }}>Merit: {a.meritScore ?? "N/A"} · Status: {a.status}</div>
              </div>
              <div style={{ textAlign: "right" }}>
                {a.allocatedSeat ? <div style={{ color: "green", fontWeight: 700 }}>Allocated: {a.allocatedSeat}</div> : <div>{a.status}</div>}
                <div style={{ marginTop: 6 }}>
                  <button onClick={() => { if (a.status==='Selected') downloadAdmitCard(a); else alert('Only Selected get admit.');}} style={styles.smallButton}>Admit</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  // Main render
  return (
    <div style={styles.app}>
      <header style={styles.header}>
        <h1 style={{ margin: 0 }}>Admission Automation</h1>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <nav style={{ display: "flex", gap: 8 }}>
            <button style={navBtn(activeTab === "apply")} onClick={() => setActiveTab("apply")}>Apply</button>
            <button style={navBtn(activeTab === "myapps")} onClick={() => setActiveTab("myapps")}>My Applications</button>
            <button style={navBtn(activeTab === "merit")} onClick={() => setActiveTab("merit")}>Merit List</button>
            <button style={navBtn(activeTab === "admin")} onClick={() => setActiveTab("admin")}>Admin</button>
          </nav>

          <div style={{ marginLeft: 12 }}>
            {adminLoggedIn ? <button style={styles.smallButton} onClick={adminLogout}>Admin Logout</button> : <button style={styles.smallButton} onClick={() => setActiveTab("admin")}>Admin Login</button>}
          </div>
        </div>
      </header>

      <main style={styles.main}>
        <div style={styles.leftCol}>
          {activeTab === "apply" && (
            <div style={styles.card}>
              <h2 style={styles.cardTitle}>Application Form</h2>
              <form onSubmit={submitApplication} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <input placeholder="Full Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} style={styles.input} />
                <input placeholder="Email *" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} style={styles.input} />
                <input placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} style={styles.input} />
                <input placeholder="Roll Number *" value={form.roll} onChange={(e) => setForm({ ...form, roll: e.target.value })} style={styles.input} />

                <div style={{ display: "flex", gap: 8 }}>
                  <select value={form.course} onChange={(e) => setForm({ ...form, course: e.target.value })} style={{ ...styles.input, flex: 1 }}>
                    <option>BTech</option>
                    <option>MTech</option>
                    <option>MCA</option>
                    <option>BSc</option>
                  </select>
                  <input placeholder="Branch *" value={form.branch} onChange={(e) => setForm({ ...form, branch: e.target.value })} style={{ ...styles.input, flex: 1 }} />
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                  <input placeholder="10th % *" value={form.scores.tenth} onChange={(e) => setForm({ ...form, scores: { ...form.scores, tenth: e.target.value } })} style={styles.input} />
                  <input placeholder="12th % " value={form.scores.twelfth} onChange={(e) => setForm({ ...form, scores: { ...form.scores, twelfth: e.target.value } })} style={styles.input} />
                  <input placeholder="Entrance Score (JEE) " value={form.scores.entrance} onChange={(e) => setForm({ ...form, scores: { ...form.scores, entrance: e.target.value } })} style={styles.input} />
                </div>

                <div style={{ marginTop: 6 }}>
                  <label style={{ fontSize: 13, color: "#333" }}>Upload documents (each):</label>
                  <div style={{ display: "grid", gap: 6, marginTop: 8 }}>
                    <div>
                      <div style={{ fontSize: 13 }}>10th Marksheet *</div>
                      <input type="file" accept="image/*,application/pdf" onChange={async (e) => { const f = e.target.files && e.target.files[0]; if (f) await handleDocUpload(f, "tenthMarksheet"); }} />
                      <div style={{ fontSize: 12, color: "#444" }}>{form.documents.tenthMarksheet?.name ?? "No file"}</div>
                    </div>

                    <div>
                      <div style={{ fontSize: 13 }}>12th Marksheet</div>
                      <input type="file" accept="image/*,application/pdf" onChange={async (e) => { const f = e.target.files && e.target.files[0]; if (f) await handleDocUpload(f, "twelfthMarksheet"); }} />
                      <div style={{ fontSize: 12, color: "#444" }}>{form.documents.twelfthMarksheet?.name ?? "No file"}</div>
                    </div>

                    <div>
                      <div style={{ fontSize: 13 }}>JEE Result</div>
                      <input type="file" accept="image/*,application/pdf" onChange={async (e) => { const f = e.target.files && e.target.files[0]; if (f) await handleDocUpload(f, "jeeResult"); }} />
                      <div style={{ fontSize: 12, color: "#444" }}>{form.documents.jeeResult?.name ?? "No file"}</div>
                    </div>

                    <div>
                      <div style={{ fontSize: 13 }}>Aadhaar Card</div>
                      <input type="file" accept="image/*,application/pdf" onChange={async (e) => { const f = e.target.files && e.target.files[0]; if (f) await handleDocUpload(f, "aadhaarCard"); }} />
                      <div style={{ fontSize: 12, color: "#444" }}>{form.documents.aadhaarCard?.name ?? "No file"}</div>
                    </div>

                    <div>
                      <div style={{ fontSize: 13 }}>Caste Certificate</div>
                      <input type="file" accept="image/*,application/pdf" onChange={async (e) => { const f = e.target.files && e.target.files[0]; if (f) await handleDocUpload(f, "casteCertificate"); }} />
                      <div style={{ fontSize: 12, color: "#444" }}>{form.documents.casteCertificate?.name ?? "No file"}</div>
                    </div>
                  </div>
                </div>

                <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                  <button type="submit" style={styles.primaryButton}>Submit Application</button>
                  <button type="button" onClick={() => resetForm()} style={styles.ghostButton}>Reset</button>
                </div>
              </form>
            </div>
          )}

          {activeTab === "myapps" && <MyApplications />}
          {activeTab === "merit" && <MeritListView />}

          {activeTab === "admin" && (
            <>
              {!adminLoggedIn ? (
                <div style={styles.card}>
                  <h3 style={styles.cardTitle}>Admin Login</h3>
                  <form onSubmit={adminLogin} style={{ display: "flex", gap: 8 }}>
                    <input placeholder="Admin password" type="password" value={adminPass} onChange={(e) => setAdminPass(e.target.value)} style={styles.input} />
                    <button type="submit" style={styles.primaryButton}>Login</button>
                  </form>
                </div>
              ) : (
                <AdminPanel />
              )}
            </>
          )}
        </div>

        <aside style={styles.rightCol}>
          <div style={styles.card}>
            <h3 style={styles.cardTitle}>Quick Stats</h3>
            <div style={{ display: "grid", gap: 6 }}>
              <div>Total Applications: {state.applications.length}</div>
              <div>Submitted: {state.applications.filter((a) => a.status === "Submitted").length} · Verified: {state.applications.filter((a) => a.status === "Verified").length}</div>
              <div>Selected: {state.applications.filter((a) => a.status === "Selected").length}</div>
              <div>Paid: {state.applications.filter((a) => a.paymentStatus === "Paid").length}</div>
              <div>Published Merit: {state.publishedMerit ? "Yes" : "No"}</div>
            </div>
          </div>

          <div style={styles.card}>
            <h3 style={styles.cardTitle}>Seat Allocation</h3>
            {Object.keys(state.seatAllocation || {}).length === 0 ? <div>No allocation yet.</div> : Object.entries(state.seatAllocation).map(([c, n]) => <div key={c}>{c}: {n} seats</div>)}
            <hr style={{ margin: "10px 0" }} />
            <div>
              <strong>Quick actions</strong>
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <button onClick={() => {
                  const blob = new Blob([JSON.stringify(state.applications, null, 2)], { type: "application/json" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url; a.download = "applications.json"; a.click(); URL.revokeObjectURL(url);
                }} style={styles.smallButton}>Export Apps</button>

                <button onClick={() => { console.log("Applications:", state.applications); alert("Applications dumped to console."); }} style={styles.smallButton}>Console Report</button>
              </div>
            </div>
          </div>

          <div style={styles.card}>
            <h3 style={styles.cardTitle}>Help</h3>
            <div style={{ fontSize: 13, color: "#555" }}>
              - Admin password: <strong>admin123</strong><br />
              - Upload required docs before submission. 10th marksheet is required.<br />
              - After merit & seat allocation, selected applicants will be notified via mailto (opens mail client) and logged.
            </div>
          </div>
        </aside>
      </main>

      <footer style={styles.footer}>Built with ❤️ — Admission Automation Demo (frontend-only)</footer>
    </div>
  );
}

/* ----------------- Styles ----------------- */
const styles = {
  app: { minHeight: "100vh", background: "linear-gradient(180deg,#eef6ff,#ffffff)", fontFamily: "Segoe UI, Roboto, Arial, sans-serif" },
  header: { display: "flex", justifyContent: "space-between", padding: 16, alignItems: "center", borderBottom: "1px solid rgba(0,0,0,0.06)", background: "linear-gradient(90deg,#fff,#f7fbff)" },
  main: { display: "grid", gridTemplateColumns: "1fr 320px", gap: 20, padding: 20 },
  leftCol: { minWidth: 0 },
  rightCol: {},
  card: { background: "#fff", borderRadius: 10, padding: 16, boxShadow: "0 6px 18px rgba(30,50,80,0.06)", marginBottom: 16 },
  cardTitle: { margin: 0, marginBottom: 10, fontSize: 18, color: "#123" },
  input: { padding: "10px 12px", borderRadius: 8, border: "1px solid #d0d7e2", fontSize: 14, width: "100%" },
  primaryButton: { padding: "10px 14px", borderRadius: 8, background: "linear-gradient(90deg,#2563eb,#2b7cff)", color: "white", border: "none", cursor: "pointer", fontWeight: 700 },
  secondaryButton: { padding: "10px 12px", borderRadius: 8, background: "#fff", border: "1px solid #d0d7e2", cursor: "pointer" },
  ghostButton: { padding: "10px 12px", borderRadius: 8, background: "#f8fafc", border: "1px solid #eef2ff", cursor: "pointer" },
  dangerButton: { padding: "10px 12px", borderRadius: 8, background: "#ffdede", border: "1px solid #ff9a9a", cursor: "pointer" },
  smallButton: { padding: "6px 8px", borderRadius: 6, border: "1px solid #d0d7e2", background: "#fff", cursor: "pointer" },
  smallDanger: { padding: "6px 8px", borderRadius: 6, border: "1px solid #ff9a9a", background: "#fff", cursor: "pointer", color: "#b00" },
  appRow: { display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between", padding: 10, borderRadius: 8, border: "1px solid #f0f3f7", marginBottom: 8 },
  footer: { textAlign: "center", padding: 12, color: "#666", fontSize: 13 },
};

function navBtn(active) {
  return { padding: "8px 12px", borderRadius: 8, border: active ? "1px solid #2b7cff" : "1px solid transparent", background: active ? "linear-gradient(90deg,#edf4ff,#f8fbff)" : "transparent", cursor: "pointer", fontWeight: 600 };
}
