import { Html, Body, Head, Heading, Container, Text, Section } from '@react-email/components';
import { BRAND } from '@/lib/branding';

export default function BookingAcceptedEmail({ customerName, room, date, start, end }) {
  return (
    <Html>
      <Head />
      <Body style={main}>
        <Container style={container}>
          <Heading style={h1}>Booking Confirmed ✅</Heading>
          <Text style={text}>Hello {customerName},</Text>
          <Text style={text}>
            Good news! Your booking request for the {BRAND.name} has been <strong>accepted</strong> and confirmed.
          </Text>
          <Section style={section}>
            <Text style={details}><strong>Room:</strong> {room}</Text>
            <Text style={details}><strong>Date:</strong> {date}</Text>
            <Text style={details}><strong>Time:</strong> {start} to {end}</Text>
          </Section>
          <Text style={text}>
            If you need any technical assistance or room adjustments on the day of your booking, please arrive 15 minutes early.
          </Text>
          <Text style={footer}>
            — {BRAND.name}
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

const main = { backgroundColor: '#ffffff', fontFamily: 'Arial, sans-serif' };
const container = { margin: '0 auto', padding: '40px 20px', maxWidth: '600px' };
const h1 = { color: '#111527', fontSize: '26px', fontWeight: 'bold', marginBottom: '24px' };
const text = { color: '#2A2E40', fontSize: '16px', lineHeight: '24px', marginBottom: '16px' };
const section = { backgroundColor: '#F4F3EE', padding: '24px', borderRadius: '8px', margin: '24px 0', borderLeft: '4px solid #F9BA1C' };
const details = { color: '#111527', fontSize: '16px', margin: '8px 0', letterSpacing: '0.5px' };
const footer = { color: '#6B6F85', fontSize: '14px', marginTop: '32px', fontStyle: 'italic' };
