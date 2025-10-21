import React, { useState } from 'react';
import axios from 'axios';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import './MoMGenerator.css';

const MoMGenerator = () => {
  const [rawText, setRawText] = useState('');
  const [finalMoM, setFinalMoM] = useState('');
  const [editableMoM, setEditableMoM] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  const API_BASE_URL = process.env.REACT_APP_API_URL || 'https://mom-backend-viv7.onrender.com';

  const convertRelativeDateToActual = (relativeDate, meetingDate = new Date()) => {
    if (!relativeDate) return 'TBD';
    
    const dateStr = relativeDate.toLowerCase().trim();
    const baseDate = new Date(meetingDate);
    
    // If it's already a formatted date, return as is
    if (dateStr.match(/^\d{1,2}[-\/]\d{1,2}[-\/]\d{2,4}$/) || 
        dateStr.match(/^\d{4}-\d{2}-\d{2}$/) ||
        dateStr.match(/^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i)) {
      return relativeDate;
    }
    
    let targetDate = new Date(baseDate);
    
    switch (dateStr) {
      case 'today':
        // Keep as is
        break;
      case 'tomorrow':
        targetDate.setDate(baseDate.getDate() + 1);
        break;
      case 'next monday':
      case 'monday':
        targetDate = getNextWeekday(baseDate, 1);
        break;
      case 'next tuesday':
      case 'tuesday':
        targetDate = getNextWeekday(baseDate, 2);
        break;
      case 'next wednesday':
      case 'wednesday':
        targetDate = getNextWeekday(baseDate, 3);
        break;
      case 'next thursday':
      case 'thursday':
        targetDate = getNextWeekday(baseDate, 4);
        break;
      case 'next friday':
      case 'friday':
        targetDate = getNextWeekday(baseDate, 5);
        break;
      case 'next week':
        targetDate.setDate(baseDate.getDate() + 7);
        break;
      case 'next commit':
        targetDate.setDate(baseDate.getDate() + 3); // Assume 3 days for next commit
        break;
      case 'after this call':
      case 'after the call':
        targetDate.setDate(baseDate.getDate() + 1);
        break;
      case 'by tomorrow evening':
        targetDate.setDate(baseDate.getDate() + 1);
        return targetDate.toLocaleDateString('en-US', { 
          month: 'long', 
          day: 'numeric', 
          year: 'numeric' 
        }) + ' evening';
      case 'tomorrow evening':
        targetDate.setDate(baseDate.getDate() + 1);
        return targetDate.toLocaleDateString('en-US', { 
          month: 'long', 
          day: 'numeric', 
          year: 'numeric' 
        }) + ' evening';
      case 'eod':
      case 'end of day':
        // EOD means end of current day
        return `${baseDate.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })} End of Day`;
      case 'unspecified':
      case 'tbd':
      case 'none':
        return 'To Be Determined';
      default:
        // If it contains day names, convert to dates
        const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
        let foundDay = false;
        let additionalText = '';
        
        for (let i = 0; i < days.length; i++) {
          if (dateStr.includes(days[i])) {
            targetDate = getNextWeekday(baseDate, i);
            foundDay = true;
            
            // Extract any additional time/period info
            let timeMatch = dateStr.match(/(\d{1,2}\s?(am|pm|AM|PM))/);
            if (timeMatch) {
              additionalText = ' ' + timeMatch[0];
            } else if (dateStr.includes('evening')) {
              additionalText = ' evening';
            } else if (dateStr.includes('morning')) {
              additionalText = ' morning';
            } else if (dateStr.includes('afternoon')) {
              additionalText = ' afternoon';
            } else if (dateStr.includes('night')) {
              additionalText = ' night';
            }
            break;
          }
        }
        
        if (foundDay) {
          return targetDate.toLocaleDateString('en-US', { 
            month: 'long', 
            day: 'numeric', 
            year: 'numeric' 
          }) + additionalText;
        } else {
          return relativeDate; // Return original if can't parse
        }
    }
    
    return targetDate.toLocaleDateString('en-US', { 
      month: 'long', 
      day: 'numeric', 
      year: 'numeric' 
    });
  };

  const getNextWeekday = (date, targetDay) => {
    const currentDay = date.getDay();
    const daysUntilTarget = (targetDay - currentDay + 7) % 7;
    const nextDate = new Date(date);
    nextDate.setDate(date.getDate() + (daysUntilTarget === 0 ? 7 : daysUntilTarget));
    return nextDate;
  };

  const extractAttendeesFromText = (text) => {
    const attendeeSet = new Set();
    const lines = text.split('\n');
    
    // Words to exclude from attendee names (common meeting metadata)
    const excludeWords = ['date', 'time', 'meeting', 'participants', 'attendees', 'location', 'agenda', 'title', 'ended', 'started', 'transcript', 'call', 'conference'];
    
    // Look for patterns like "12:02:04 PM Name:" or "Name:"
    for (const line of lines) {
      // Pattern 1: Timestamped format "12:02:04 PM Name: message"
      const timestampMatch = line.match(/\d{1,2}:\d{2}:\d{2}\s(?:AM|PM)\s([A-Za-z]+):/);
      if (timestampMatch) {
        const name = timestampMatch[1].toLowerCase();
        if (!excludeWords.includes(name) && name.length > 2) {
          attendeeSet.add(timestampMatch[1]); // Add with original case
        }
        continue;
      }
      
      // Pattern 2: Simple "Name: message" format (but not metadata lines)
      const nameMatch = line.match(/^([A-Za-z]+):\s/);
      if (nameMatch && !line.toLowerCase().includes('date:') && !line.toLowerCase().includes('participants:')) {
        const name = nameMatch[1].toLowerCase();
        if (!excludeWords.includes(name) && name.length > 2) {
          attendeeSet.add(nameMatch[1]); // Add with original case
        }
        continue;
      }
      
      // Pattern 3: Look for "Participants:" line
      if (line.toLowerCase().includes('participants:')) {
        const participantsMatch = line.match(/participants:\s*(.+)/i);
        if (participantsMatch) {
          const names = participantsMatch[1].split(',').map(name => name.trim());
          names.forEach(name => {
            const cleanName = name.toLowerCase();
            if (!excludeWords.includes(cleanName) && name.length > 2) {
              attendeeSet.add(name);
            }
          });
        }
      }
    }
    
    // Convert set to array and join with commas
    const attendees = Array.from(attendeeSet);
    return attendees.length > 0 ? attendees.join(', ') : 'Meeting Attendees';
  };

  const handleSubmit = async () => {
    if (!rawText.trim()) {
      alert('Please enter some meeting text first!');
      return;
    }

    setIsProcessing(true);
    setFinalMoM('');

    // Simulate pipeline steps
    setTimeout(() => {
      document.querySelectorAll('.pipeline-step')[0]?.classList.add('completed');
      document.querySelectorAll('.pipeline-step')[0]?.classList.remove('active');
      document.querySelectorAll('.pipeline-step')[1]?.classList.add('active');
    }, 800);
    
    setTimeout(() => {
      document.querySelectorAll('.pipeline-step')[1]?.classList.add('completed');
      document.querySelectorAll('.pipeline-step')[1]?.classList.remove('active');
      document.querySelectorAll('.pipeline-step')[2]?.classList.add('active');
    }, 1800);
    
    setTimeout(() => {
      document.querySelectorAll('.pipeline-step')[2]?.classList.add('completed');
      document.querySelectorAll('.pipeline-step')[2]?.classList.remove('active');
      document.querySelectorAll('.pipeline-step')[3]?.classList.add('active');
    }, 2800);
    
    setTimeout(() => {
      document.querySelectorAll('.pipeline-step')[3]?.classList.add('completed');
      document.querySelectorAll('.pipeline-step')[3]?.classList.remove('active');
      document.querySelectorAll('.pipeline-step')[4]?.classList.add('active');
    }, 3800);

    try {
      // Extract attendees from transcript
      const extractedAttendees = extractAttendeesFromText(rawText);
      
      const response = await axios.post(`${API_BASE_URL}/generate-mom`, {
        raw_text: rawText,
        meeting_title: 'Team Meeting',
        attendees: extractedAttendees,
        end_time: 'Not specified',
        next_meeting: 'To be scheduled'
      });

      if (response.data.success) {
        setTimeout(() => {
          document.querySelectorAll('.pipeline-step')[4]?.classList.add('completed');
          document.querySelectorAll('.pipeline-step')[4]?.classList.remove('active');
          setFinalMoM(response.data.mom);
          setEditableMoM(response.data.mom);
          setIsEditing(false);
          setIsProcessing(false);
        }, 4500);
      } else {
        alert('Failed to generate MoM');
        setIsProcessing(false);
      }

    } catch (error) {
      console.error('Error generating MoM:', error);
      alert('Failed to generate MoM. Please check if the backend server is running.');
      setIsProcessing(false);
    }
  };

  const renderFormattedContent = (content) => {
    if (!content) return null;
    
    const lines = content.split('\n');
    const elements = [];
    let key = 0;
    
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      
      // Main heading
      if (line.startsWith('# ')) {
        elements.push(
          <h1 key={key++} className="clean-title">
            {line.replace('# ', '')}
          </h1>
        );
      }
      // Section headings
      else if (line.startsWith('## ')) {
        const sectionTitle = line.replace('## ', '');
        // Special styling for risk assessment section
        if (sectionTitle === 'RISK ASSESSMENT') {
          elements.push(
            <h2 key={key++} className="clean-section risk-section">
              ⚠️ {sectionTitle}
            </h2>
          );
        } else {
          elements.push(
            <h2 key={key++} className="clean-section">
              {sectionTitle}
            </h2>
          );
        }
      }
      // Table handling for action items
      else if (line.startsWith('|') && line.includes('Task') && line.includes('Assigned To') && line.includes('Deadline')) {
        // Found table header, collect all table rows
        const tableRows = [];
        let j = i;
        
        // Process header row
        const headerCells = line.split('|').map(cell => cell.trim()).filter(cell => cell);
        
        // Skip separator row if it exists
        if (j + 1 < lines.length && lines[j + 1].includes('---')) {
          j++;
        }
        
        // Collect data rows
        j++;
        while (j < lines.length && lines[j].startsWith('|')) {
          const cells = lines[j].split('|').map(cell => cell.trim()).filter(cell => cell);
          if (cells.length >= 3) {
            tableRows.push(cells);
          }
          j++;
        }
        
        // Render as table
        if (tableRows.length > 0) {
          elements.push(
            <table key={key++} className="action-items-table" style={{
              width: '100%',
              borderCollapse: 'collapse',
              marginTop: '10px',
              marginBottom: '20px',
              border: '1px solid #ddd'
            }}>
              <thead>
                <tr style={{ backgroundColor: '#f5f5f5' }}>
                  {headerCells.map((header, idx) => (
                    <th key={idx} style={{
                      padding: '12px 8px',
                      border: '1px solid #ddd',
                      fontWeight: 'bold',
                      textAlign: 'left'
                    }}>
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tableRows.map((row, rowIdx) => (
                  <tr key={rowIdx} style={{ backgroundColor: rowIdx % 2 === 0 ? '#fff' : '#f9f9f9' }}>
                    {row.map((cell, cellIdx) => (
                      <td key={cellIdx} style={{
                        padding: '10px 8px',
                        border: '1px solid #ddd',
                        verticalAlign: 'top'
                      }}>
                        {cellIdx === 2 ? convertRelativeDateToActual(cell) : cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          );
        }
        
        // Skip to after the table
        i = j - 1;
      }
      // Overall Risk Level special formatting
      else if (line.includes('**Overall Risk Level:**')) {
        const riskLevelMatch = line.match(/\*\*Overall Risk Level:\*\*\s*(\w+)/);
        if (riskLevelMatch) {
          const level = riskLevelMatch[1];
          const levelClass = level.toLowerCase() === 'high' ? 'high-risk' : 
                           level.toLowerCase() === 'medium' ? 'medium-risk' : 'low-risk';
          elements.push(
            <div key={key++} className={`overall-risk-level ${levelClass}`}>
              <strong>Overall Risk Level: {level}</strong>
            </div>
          );
        }
      }
      // Key Concerns special formatting
      else if (line.includes('**Key Concerns:**')) {
        const concernsMatch = line.match(/\*\*Key Concerns:\*\*\s*(.*)/);
        if (concernsMatch) {
          elements.push(
            <div key={key++} className="key-concerns">
              <strong>Key Concerns:</strong> {concernsMatch[1]}
            </div>
          );
        }
      }
      // Bold text
      else if (line.includes('**')) {
        const formattedLine = line.split('**').map((part, index) => 
          index % 2 === 1 ? <strong key={index}>{part}</strong> : part
        );
        elements.push(
          <p key={key++} className="clean-text">
            {formattedLine}
          </p>
        );
      }
      // Risk items with special formatting - collect the full risk item
      else if (line.match(/^\d+\.\s\*\*(.*)\*\*/)) {
        const riskMatch = line.match(/^\d+\.\s\*\*(.*)\*\*/);
        if (riskMatch) {
          // Start collecting risk details
          let riskDetails = [];
          let j = i + 1;
          
          // Collect all details for this risk
          while (j < lines.length && 
                 (lines[j].trim().startsWith('   - *Category:*') ||
                  lines[j].trim().startsWith('   - *Context:*') ||
                  lines[j].trim().startsWith('   - *Raised by:*') ||
                  lines[j].trim().startsWith('   - *Suggested Mitigation:*'))) {
            const detailMatch = lines[j].match(/\s*- \*(.*?):\*\s*(.*)/);
            if (detailMatch) {
              const [, label, value] = detailMatch;
              riskDetails.push({ label, value });
            }
            j++;
          }
          
          // Create the complete risk item
          elements.push(
            <div key={key++} className="risk-item">
              <h4 className="risk-title">{riskMatch[1]}</h4>
              {riskDetails.map((detail, idx) => (
                <div key={idx} className="risk-detail">
                  <span className="risk-label">{detail.label}:</span>
                  <span className="risk-value">{detail.value}</span>
                </div>
              ))}
            </div>
          );
          
          // Skip the processed lines
          i = j - 1;
        }
      }
      // High priority risks header
      else if (line.includes('🔴 HIGH PRIORITY RISKS')) {
        elements.push(
          <div key={key++} className="risk-priority-header high-risk">
            🔴 HIGH PRIORITY RISKS
          </div>
        );
      }
      // Medium priority risks header
      else if (line.includes('🟡 MEDIUM PRIORITY RISKS')) {
        elements.push(
          <div key={key++} className="risk-priority-header medium-risk">
            🟡 MEDIUM PRIORITY RISKS
          </div>
        );
      }
      // Low priority risks header  
      else if (line.includes('🟢 LOW PRIORITY RISKS')) {
        elements.push(
          <div key={key++} className="risk-priority-header low-risk">
            🟢 LOW PRIORITY RISKS
          </div>
        );
      }
      // Regular text
      else if (line.trim()) {
        elements.push(
          <p key={key++} className="clean-text">
            {line}
          </p>
        );
      }
      // Empty lines
      else {
        elements.push(<br key={key++} />);
      }
    }
    
    return elements;
  };

  const parseMoMData = (content) => {
    const lines = content.split('\n');
    const data = {
      title: '',
      date: '',
      attendees: '',
      summary: '',
      decisions: [],
      actionItems: [],
      risks: [],
      overallRiskLevel: 'LOW'
    };

    let currentSection = '';
    let summaryLines = [];
    let decisionLines = [];
    let riskLines = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      
      if (line.includes('**Meeting Title:**')) {
        data.title = line.replace('**Meeting Title:**', '').trim();
      } else if (line.includes('**Date:**')) {
        data.date = line.replace('**Date:**', '').trim();
      } else if (line.includes('**Attendees:**')) {
        data.attendees = line.replace('**Attendees:**', '').trim();
      } else if (line === '## EXECUTIVE SUMMARY') {
        currentSection = 'summary';
      } else if (line === '## KEY DECISIONS MADE') {
        currentSection = 'decisions';
      } else if (line === '## ACTION ITEMS') {
        currentSection = 'actionItems';
      } else if (line === '## RISK ASSESSMENT') {
        currentSection = 'risks';
      } else if (line.includes('**Overall Risk Level:**')) {
        const riskMatch = line.match(/\*\*Overall Risk Level:\*\*\s*(\w+)/);
        if (riskMatch) {
          data.overallRiskLevel = riskMatch[1];
        }
      } else if (line.startsWith('|') && currentSection === 'actionItems') {
        if (line.includes('Task') && line.includes('Assigned To') && line.includes('Deadline')) {
          // Skip header row
          continue;
        } else if (line.includes('---')) {
          // Skip separator row
          continue;
        } else {
          const parts = line.split('|').map(part => part.trim()).filter(part => part);
          if (parts.length >= 3) {
            data.actionItems.push({
              task: parts[0] || '',
              assignedTo: parts[1] || '',
              deadline: parts[2] || ''
            });
          }
        }
      } else if (currentSection === 'summary' && line && !line.startsWith('---') && !line.startsWith('##')) {
        summaryLines.push(line);
      } else if (currentSection === 'decisions' && line && !line.startsWith('---') && !line.startsWith('##')) {
        if (line.match(/^\d+\./)) {
          decisionLines.push(line);
        }
      } else if (currentSection === 'risks' && line && !line.startsWith('---') && !line.startsWith('##')) {
        if (line.match(/^\d+\.\s\*\*(.*)\*\*/)) {
          const riskMatch = line.match(/^\d+\.\s\*\*(.*)\*\*/);
          if (riskMatch) {
            riskLines.push(riskMatch[1]);
          }
        }
      }
    }

    data.summary = summaryLines.join(' ').trim();
    data.decisions = decisionLines;
    data.risks = riskLines;

    return data;
  };

  const generatePDF = () => {
    const contentToProcess = isEditing ? editableMoM : finalMoM;
    if (!contentToProcess) return;

    const data = parseMoMData(contentToProcess);
    const doc = new jsPDF();
    
    const margin = 25;
    const pageWidth = 210;
    
    let yPosition = 30;
    
    // Title - exactly like the template
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.text(data.title || 'Meeting Minutes', pageWidth/2, yPosition, { align: 'center' });
    
    yPosition += 25;
    
    // Meeting Details Table - exactly like your template
    const tableData = [
      ['Topic:', data.title || 'Meeting Discussion'],
      ['Date:', data.date || new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })],
      ['Time:', '7:00 PM'],
      ['Church Name:', 'Organization Name'],
      ['Location:', 'Conference Room'],
      ['Preparer:', 'Meeting Secretary']
    ];
    
    autoTable(doc, {
      startY: yPosition,
      body: tableData,
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 11,
        cellPadding: 4,
        lineColor: [180, 180, 180],
        lineWidth: 0.5
      },
      columnStyles: {
        0: { 
          cellWidth: 35,
          fontStyle: 'bold',
          fillColor: [245, 245, 245]
        },
        1: { 
          cellWidth: 130,
          fillColor: [255, 255, 255]
        }
      },
      margin: { left: margin }
    });
    
    yPosition = doc.lastAutoTable.finalY + 20;
    
    // Attendees Section - exactly like template
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text('Attendees:', margin, yPosition);
    
    yPosition += 15;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    
    if (data.attendees) {
      const attendeesList = data.attendees.split(',').map(name => name.trim());
      attendeesList.forEach((attendee, index) => {
        doc.text(`• ${attendee}`, margin + 5, yPosition);
        yPosition += 7;
      });
    } else {
      doc.text('• Meeting Participants', margin + 5, yPosition);
      yPosition += 7;
    }
    
    yPosition += 15;
    
    // Meeting Agenda / Outline Section - exactly like template
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text('Meeting Agenda / Outline:', margin, yPosition);
    
    yPosition += 15;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    
    if (data.summary) {
      // Clean and format the summary into structured points
      let cleanSummary = data.summary
        .replace(/\*\*/g, '')
        .replace(/Meeting Summary:|Summary:/gi, '')
        .trim();
      
      // Break into structured bullet points
      const sentences = cleanSummary.split(/[.!?]\s+/);
      let processedSentences = [];
      
      sentences.forEach(sentence => {
        if (sentence.trim() && sentence.length > 10) {
          // Clean up the sentence and remove any existing bullets
          let cleanSentence = sentence.trim()
            .replace(/^[•*-]\s*/, '') // Remove existing bullets
            .replace(/^\d+\.\s*/, ''); // Remove numbering
          
          if (!cleanSentence.endsWith('.') && !cleanSentence.endsWith('!') && !cleanSentence.endsWith('?')) {
            cleanSentence += '.';
          }
          processedSentences.push(cleanSentence);
        }
      });
      
      // Display as structured points
      if (processedSentences.length > 0) {
        processedSentences.forEach((point, index) => {
          if (yPosition > 250) {
            doc.addPage();
            yPosition = 30;
          }
          
          // Add single bullet point with proper text wrapping
          const bulletText = `• ${point}`;
          const wrappedLines = doc.splitTextToSize(bulletText, pageWidth - (margin * 2));
          
          // Check if wrapped text will fit on current page
          if (yPosition + (wrappedLines.length * 5) > 280) {
            doc.addPage();
            yPosition = 30;
          }
          
          doc.text(wrappedLines, margin, yPosition);
          yPosition += wrappedLines.length * 5 + 3;
        });
      } else {
        doc.text('• The meeting covered various agenda items and discussions.', margin, yPosition);
        yPosition += 8;
      }
      
      yPosition += 10;
    } else {
      doc.text('• The meeting covered various topics and discussions as outlined in the agenda.', margin, yPosition);
      yPosition += 15;
    }
    
    // Check for new page
    if (yPosition > 200) {
      doc.addPage();
      yPosition = 30;
    }
    
    // Decisions Made Section - exactly like template
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text('Decisions Made:', margin, yPosition);
    
    yPosition += 15;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    
    if (data.decisions.length > 0) {
      data.decisions.forEach((decision, index) => {
        if (yPosition > 260) {
          doc.addPage();
          yPosition = 30;
        }
        
        const cleanDecision = decision
          .replace(/^\d+\.\s*\*\*/, '')
          .replace(/\*\*$/, '')
          .replace(/\*\*/g, '')
          .trim();
        
        // Format like the template with proper text wrapping
        const parts = cleanDecision.split(':');
        if (parts.length > 1) {
          // Handle decision with label and description
          const label = parts[0];
          const description = parts.slice(1).join(':').trim();
          
          // Calculate available width for wrapping
          const availableWidth = pageWidth - (margin * 2) - 10; // Extra margin for bullet
          
          // Wrap the entire decision text
          const fullText = `• ${label}: ${description}`;
          const wrappedLines = doc.splitTextToSize(fullText, availableWidth);
          
          // Check if wrapped text will fit on current page
          const neededHeight = wrappedLines.length * 5;
          if (yPosition + neededHeight > 270) {
            doc.addPage();
            yPosition = 30;
          }
          
          // Render the wrapped text
          doc.text(wrappedLines, margin + 5, yPosition);
          yPosition += neededHeight + 3;
        } else {
          // Handle decision without colon separator
          const availableWidth = pageWidth - (margin * 2) - 10;
          const bulletText = `• ${cleanDecision}`;
          const wrappedLines = doc.splitTextToSize(bulletText, availableWidth);
          
          // Check if wrapped text will fit on current page
          const neededHeight = wrappedLines.length * 5;
          if (yPosition + neededHeight > 270) {
            doc.addPage();
            yPosition = 30;
          }
          
          doc.text(wrappedLines, margin + 5, yPosition);
          yPosition += neededHeight + 3;
        }
      });
    } else {
      doc.text('• No specific decisions were recorded in this meeting', margin + 5, yPosition);
      yPosition += 10;
    }
    
    yPosition += 15;
    
    // Action Items Section - exactly like template
    if (yPosition > 150) {
      doc.addPage();
      yPosition = 30;
    }
    
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text('Action Items:', margin, yPosition);
    
    yPosition += 15;
    
    if (data.actionItems.length > 0) {
      // Create clean action items data with converted dates
      const cleanActionItems = data.actionItems.map(item => [
        (item.task || 'Task not specified').replace(/\*/g, '').trim(),
        (item.assignedTo || 'Unassigned').replace(/\*/g, '').trim(),
        convertRelativeDateToActual((item.deadline || 'TBD').replace(/\*/g, '').trim())
      ]);
      
      autoTable(doc, {
        startY: yPosition,
        head: [['Task Description', 'Assigned To', 'Deadline']],
        body: cleanActionItems,
        theme: 'grid',
        styles: {
          font: 'helvetica',
          fontSize: 10,
          cellPadding: 5,
          lineColor: [150, 150, 150],
          lineWidth: 0.5
        },
        headStyles: {
          fillColor: [230, 230, 230],
          textColor: [0, 0, 0],
          fontStyle: 'bold',
          fontSize: 11
        },
        alternateRowStyles: {
          fillColor: [248, 248, 248]
        },
        columnStyles: {
          0: { cellWidth: 90 },
          1: { cellWidth: 45, halign: 'center' },
          2: { cellWidth: 40, halign: 'center' }
        },
        margin: { left: margin }
      });
    } else {
      doc.text('No action items were identified in this meeting.', margin, yPosition);
    }

    yPosition = doc.lastAutoTable ? doc.lastAutoTable.finalY + 20 : yPosition + 20;
    
    // Risk Assessment Section
    if (yPosition > 150) {
      doc.addPage();
      yPosition = 30;
    }
    
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text('Risk Assessment:', margin, yPosition);
    
    yPosition += 15;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    
    // Overall Risk Level
    doc.setFont('helvetica', 'bold');
    doc.text(`Overall Risk Level: ${data.overallRiskLevel || 'LOW'}`, margin, yPosition);
    yPosition += 10;
    doc.setFont('helvetica', 'normal');
    
    if (data.risks && data.risks.length > 0) {
      data.risks.forEach((risk, index) => {
        if (yPosition > 260) {
          doc.addPage();
          yPosition = 30;
        }
        
        const availableWidth = pageWidth - (margin * 2) - 10;
        const bulletText = `• ${risk}`;
        const wrappedLines = doc.splitTextToSize(bulletText, availableWidth);
        
        // Check if wrapped text will fit on current page
        const neededHeight = wrappedLines.length * 5;
        if (yPosition + neededHeight > 270) {
          doc.addPage();
          yPosition = 30;
        }
        
        doc.text(wrappedLines, margin + 5, yPosition);
        yPosition += neededHeight + 3;
      });
    } else {
      doc.text('• No significant risks identified in this meeting', margin + 5, yPosition);
      yPosition += 10;
    }

    // Clean filename
    const cleanTitle = (data.title || 'Meeting_Minutes')
      .replace(/[^a-zA-Z0-9\s]/g, '')
      .replace(/\s+/g, '_')
      .substring(0, 30);
    
    doc.save(`${cleanTitle}_${new Date().toISOString().split('T')[0]}.pdf`);
  };

  return (
    <div className="mom-generator">
      <div className="hero-section">
        <div className="hero-container">
          <h1 className="hero-title">Meeting Minutes Generator</h1>
          <p className="hero-subtitle">Transform raw meeting notes into professional, structured documentation</p>
        </div>
      </div>
      
      <div className="container">
        
        <textarea
          className="text-input"
          placeholder="Enter your meeting transcript, notes, or discussion points here... 

Supports multiple formats:
• Timestamped transcripts: [00:00:02] Speaker: Message
• Simple notes: - Discussion points
• Conversation logs: Name: Message content"
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          rows={15}
        />

        <button 
          className="generate-button"
          onClick={handleSubmit}
          disabled={isProcessing || !rawText.trim()}
        >
          {isProcessing ? 'Processing...' : 'Generate MoM'}
        </button>

        {isProcessing && (
          <div className="loading-container">
            <div className="pipeline-loading">
              <h3>Generating Your Meeting Minutes</h3>
              <div className="pipeline-steps">
                <div className="pipeline-step active">
                  <div className="step-icon">📝</div>
                  <span>Analyzing Transcript</span>
                  <div className="step-progress"></div>
                </div>
                <div className="pipeline-step">
                  <div className="step-icon">🔍</div>
                  <span>Extracting Key Points</span>
                  <div className="step-progress"></div>
                </div>
                <div className="pipeline-step">
                  <div className="step-icon">⚡</div>
                  <span>Identifying Decisions</span>
                  <div className="step-progress"></div>
                </div>
                <div className="pipeline-step">
                  <div className="step-icon">⚠️</div>
                  <span>Assessing Risks</span>
                  <div className="step-progress"></div>
                </div>
                <div className="pipeline-step">
                  <div className="step-icon">✨</div>
                  <span>Formatting Document</span>
                  <div className="step-progress"></div>
                </div>
              </div>
            </div>
          </div>
        )}

        {finalMoM && (
          <div className="results-container">
            <div className="results-header">
              <div className="results-title">
                <div className="status-indicator"></div>
                <h2>Meeting Minutes Ready</h2>
              </div>
              
              <div className="action-buttons">
                <button 
                  className={`action-btn edit-btn ${isEditing ? 'active' : ''}`}
                  onClick={() => setIsEditing(!isEditing)}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                  {isEditing ? 'Preview' : 'Edit'}
                </button>
                
                <button className="action-btn download-btn" onClick={generatePDF}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                    <polyline points="7,10 12,15 17,10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                    <line x1="12" y1="15" x2="12" y2="3" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
                  </svg>
                  Download PDF
                </button>
              </div>
            </div>

            <div className="content-viewer">
              {isEditing ? (
                <div className="editor-container">
                  <div className="editor-toolbar">
                    <span className="editor-label">Editing Mode</span>
                  </div>
                  <textarea
                    className="content-editor"
                    value={editableMoM}
                    onChange={(e) => setEditableMoM(e.target.value)}
                    rows={25}
                    placeholder="Edit your meeting minutes here..."
                  />
                </div>
              ) : (
                <div className="preview-container">
                  <div className="preview-toolbar">
                    <span className="preview-label">Preview</span>
                  </div>
                  <div className="formatted-preview">
                    {renderFormattedContent(editableMoM || finalMoM)}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default MoMGenerator;